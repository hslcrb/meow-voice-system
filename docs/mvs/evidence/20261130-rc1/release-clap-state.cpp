// Offline project state round trip through the shipped Linux CLAP.
#define main clap_process_probe_main
#include "release-clap-process.cpp"
#undef main
#include <clap/ext/params.h>
#include <clap/ext/state.h>

struct File { std::vector<uint8_t> bytes; size_t at{}, limit{}; bool fail{}; };
static int64_t CLAP_ABI write_bytes(const clap_ostream_t *s,const void *p,uint64_t n){
 auto &f=*static_cast<File*>(s->ctx);if(f.fail)return -1;
 const auto take=std::min<uint64_t>(n,f.limit);
 auto *q=static_cast<const uint8_t*>(p);f.bytes.insert(f.bytes.end(),q,q+take);return take;
}
static int64_t CLAP_ABI read_bytes(const clap_istream_t *s,void *p,uint64_t n){
 auto &f=*static_cast<File*>(s->ctx);if(f.fail)return -1;
 const auto take=std::min<uint64_t>({n,f.limit,f.bytes.size()-f.at});
 if(take)std::memcpy(p,f.bytes.data()+f.at,take);
 f.at+=take;return take;
}
struct Config { int mode{};File *state{};double changed{};uint32_t count{}; };
static void setup(const clap_plugin_t *p,void *ptr) {
 auto &c=*static_cast<Config*>(ptr);
 auto *par=static_cast<const clap_plugin_params_t*>(p->get_extension(p,CLAP_EXT_PARAMS));
 auto *state=static_cast<const clap_plugin_state_t*>(p->get_extension(p,CLAP_EXT_STATE));
 need(par&&state,"missing required CLAP extension");
 clap_param_info_t gain{};
 c.count=par->count(p);
 need(c.count==13,"unexpected parameter count");
 for(uint32_t i=0;i<c.count;i++){
  clap_param_info_t info{};need(par->get_info(p,i,&info),"parameter enumeration failed");
  if(std::strcmp(info.name,"Gain")==0)gain=info;
 }
 need(std::strcmp(gain.name,"Gain")==0&&gain.max_value>gain.min_value,"Gain unavailable");
 auto get_gain=[&]{double value=0;need(par->get_value(p,gain.id,&value),"Gain read failed");return value;};
 need(std::abs(get_gain()-gain.default_value)<1e-6,"new instance differs from default");
 if(c.mode==0)return;
 if(c.mode==1){
  need(par->text_to_value(p,gain.id,"-12",&c.changed),"Gain input format unsupported");
  need(c.changed>=gain.min_value&&c.changed<=gain.max_value&&std::abs(gain.default_value-c.changed)>1e-5,"Gain test target invalid");
  clap_event_param_value_t value{};
  value.header={sizeof(value),0,CLAP_CORE_EVENT_SPACE_ID,CLAP_EVENT_PARAM_VALUE,0};
  value.param_id=gain.id;value.cookie=gain.cookie;
  value.note_id=value.port_index=value.channel=value.key=-1;value.value=c.changed;
  EventList payload{{&value.header}};
  clap_input_events_t in{&payload,count,get};clap_output_events_t out{nullptr,push};
  par->flush(p,&in,&out);
  need(std::abs(get_gain()-c.changed)<1e-5,"automation did not apply Gain");
  const clap_ostream_t stream{c.state,write_bytes};
  need(state->save(p,&stream),"state save failed");need(!c.state->bytes.empty(),"empty state");
 }else{
  c.state->at=0;
  const clap_istream_t stream{c.state,read_bytes};
  if(c.mode==2){need(state->load(p,&stream),"state load failed");need(std::abs(get_gain()-c.changed)<1e-5,"restored parameter mismatch");}
  else {need(!state->load(p,&stream),"I/O read failure accepted");need(std::abs(get_gain()-gain.default_value)<1e-6,"failed load changed Gain");}
 }
}
int main(int argc,char **argv){
 need(argc==2,"usage: release-clap-state /abs/CHIMERA.clap");
 auto *so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
 need(so,"load failed");
 auto *entry=static_cast<const clap_plugin_entry_t*>(dlsym(so,"clap_entry"));
 need(entry&&clap_version_is_compatible(entry->clap_version)&&entry->init(argv[1]),"entry/init failed");
 auto *f=static_cast<const clap_plugin_factory_t*>(entry->get_factory(CLAP_PLUGIN_FACTORY_ID));
 need(f&&f->get_plugin_count(f)==1,"factory invalid");
 auto *d=f->get_plugin_descriptor(f,0);need(d,"missing descriptor");
 Context ctx{std::this_thread::get_id()};
 const clap_host_t h{CLAP_VERSION,&ctx,"MVS offline state","MVS","https://github.com/hslcrb/meow-voice-system","0.1",extension,noop,noop,request_callback};
 std::puts("rate,block,state_bytes,param_count,gain_host_units,default_rms,set_rms,restored_exact,failed_read_unchanged");
 for(const auto &c:{std::pair{44100,64u},std::pair{48000,128u},std::pair{96000,512u}}){
  File file{{},0,5,false};Config orig{},changed{1,&file};
  auto play=[&](Config &cfg){return render(f,d->id,&h,c.first,c.second,true,false,setup,&cfg).output;};
  auto baseline=play(orig),set=play(changed);
  need(baseline.size()==set.size()&&baseline!=set,"Gain did not change rendered output");
  file.limit=7;Config restore{2,&file,changed.changed};
  auto restored=play(restore);
  const auto exact=[](const auto &a,const auto &b){return a.size()==b.size()&&!std::memcmp(a.data(),b.data(),a.size()*sizeof(float));};
  need(exact(set,restored),"fresh instance did not reproduce saved render");
  file.fail=true;Config failure{3,&file,changed.changed};
  auto error=play(failure);need(exact(baseline,error),"failed state read changed default samples");
  const auto rms=[](const auto &s){double q=0;for(auto x:s)q+=static_cast<double>(x)*x;return std::sqrt(q/s.size());};
  need(rms(set)<rms(baseline),"lower Gain did not reduce RMS");
  std::printf("%d,%u,%zu,%u,%.9f,%.9f,%.9f,yes,yes\n",c.first,c.second,file.bytes.size(),changed.count,changed.changed,rms(baseline),rms(set));
 }
 entry->deinit();need(dlclose(so)==0,"unload failed");
}
