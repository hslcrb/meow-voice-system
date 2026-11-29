// Exercise bundled VST3 IComponent state and its single-component edit controller, not a DAW.
#define main vst3_process_probe_main
#include "release-vst3-process.cpp"
#undef main
#include <pluginterfaces/base/ibstream.h>
#include <pluginterfaces/vst/ivsteditcontroller.h>
#include <pluginterfaces/vst/ivstparameterchanges.h>

struct Stream final:IBStream {
 std::atomic<uint32> refs{1};
 std::vector<uint8_t> bytes;
 size_t at{};bool fail{};
 tresult PLUGIN_API queryInterface(const TUID id,void **out)override{
   *out=nullptr;if(!same(id,INLINE_UID_OF(FUnknown))&&!same(id,INLINE_UID_OF(IBStream)))return kNoInterface;
   *out=static_cast<IBStream*>(this);addRef();return kResultOk;
 }
 uint32 PLUGIN_API addRef()override{return ++refs;}
 uint32 PLUGIN_API release()override{return --refs;}
 tresult PLUGIN_API read(void *dst,int32 n,int32 *copied)override{
   if(copied)*copied=0;
   if(fail||n<0)return kResultFalse;
   const auto len=std::min(static_cast<size_t>(n),bytes.size()-at);
   if(len)std::memcpy(dst,bytes.data()+at,len);
   at+=len;if(copied)*copied=static_cast<int32>(len);return kResultOk;
 }
 tresult PLUGIN_API write(void *src,int32 n,int32 *copied)override{
   if(copied)*copied=0;
   if(fail||n<0||static_cast<size_t>(n)>65536-at)return kResultFalse;
   const auto len=static_cast<size_t>(n);
   bytes.resize(std::max(bytes.size(),at+len));if(len)std::memcpy(bytes.data()+at,src,len);
   at+=len;if(copied)*copied=n;return kResultOk;
 }
 tresult PLUGIN_API seek(int64 delta,int32 mode,int64 *result)override{
   if(mode<kIBSeekSet||mode>kIBSeekEnd||delta < -65536||delta>65536)return kInvalidArgument;
   const auto origin=static_cast<int64>(mode==kIBSeekSet?0:mode==kIBSeekCur?at:bytes.size());
   const auto next=origin+delta;
   if(next<0||next>static_cast<int64>(bytes.size()))return kInvalidArgument;
   at=static_cast<size_t>(next);if(result)*result=next;return kResultOk;
 }
 tresult PLUGIN_API tell(int64 *pos)override{if(!pos)return kInvalidArgument;*pos=at;return kResultOk;}
};

template <class Interface, const auto &uid> struct Object:Interface {
 std::atomic<uint32> refs{1};
 tresult PLUGIN_API queryInterface(const TUID id,void **out)override{
  *out=nullptr;if(!same(id,INLINE_UID_OF(FUnknown))&&!same(id,uid))return kNoInterface;
  *out=static_cast<Interface*>(this);addRef();return kResultOk;
 }
 uint32 PLUGIN_API addRef()override{return ++refs;}
 uint32 PLUGIN_API release()override{return --refs;}
};
struct Queue final:Object<IParamValueQueue,IParamValueQueue_iid> {
 ParamID id{};ParamValue value{};
 ParamID PLUGIN_API getParameterId()override{return id;}
 int32 PLUGIN_API getPointCount()override{return 1;}
 tresult PLUGIN_API getPoint(int32 index,int32 &offset,ParamValue &out)override{
  if(index!=0)return kInvalidArgument;
  offset=0;out=value;return kResultOk;
 }
 tresult PLUGIN_API addPoint(int32,ParamValue,int32 &)override{return kNotImplemented;}
};
struct Changes final:Object<IParameterChanges,IParameterChanges_iid>{
 Queue queue;
 int32 PLUGIN_API getParameterCount()override{return 1;}
 IParamValueQueue *PLUGIN_API getParameterData(int32 index)override{return index==0?&queue:nullptr;}
 IParamValueQueue *PLUGIN_API addParameterData(const ParamID &,int32 &)override{return nullptr;}
};
struct Config {int mode{};Stream *stream{};ParamValue target{};int32 params{};Changes changes;ParamValue controllerAfterLoad{};tresult syncStatus{};};
static void setup_state(IComponent *p,void *opaque){
 auto &c=*static_cast<Config*>(opaque);
 void *raw=nullptr;
 need(p->queryInterface(INLINE_UID_OF(IEditController),&raw)==kResultOk&&raw,"single component edit controller missing");
 auto *ed=static_cast<IEditController*>(raw);c.params=ed->getParameterCount();
 need(c.params>=13,"too few VST3 parameters");
 ParameterInfo gain{};bool found=false;
 for(int32 i=0;i<c.params;i++){
  ParameterInfo info{};need(ed->getParameterInfo(i,info)==kResultOk,"parameter info failed");
  const auto *s=info.title;
  if(s[0]=='G'&&s[1]=='a'&&s[2]=='i'&&s[3]=='n'&&s[4]==0){gain=info;found=true;break;}
 }
 need(found,"Gain parameter not found");
 const auto actual=[&]{return ed->getParamNormalized(gain.id);};
 need(std::abs(actual()-gain.defaultNormalizedValue)<1e-6,"fresh Gain not default");
 if(c.mode==1){
  String128 label{};label[0]='-';label[1]='1';label[2]='2';
  need(ed->getParamValueByString(gain.id,label,c.target)==kResultOk&&c.target<gain.defaultNormalizedValue,"Gain text conversion failed");
  c.changes.queue.id=gain.id;c.changes.queue.value=c.target;

 }else if(c.mode==2){
  c.stream->at=0;
  const auto status=p->setState(c.stream);
  need(status==kResultOk&&c.stream->at==c.stream->bytes.size(),"VST3 setState rejected saved bytes or did not consume complete stream");
  c.stream->at=0;
  c.syncStatus=ed->setComponentState(c.stream);
  c.controllerAfterLoad=actual();
 }else if(c.mode==3){
  c.stream->at=0;
  need(p->setState(c.stream)!=kResultOk&&std::abs(actual()-gain.defaultNormalizedValue)<1e-6,"I/O failure not isolated");
 }
 ed->release();
}

static void save_after(IComponent *p,void *opaque){
 auto &c=*static_cast<Config*>(opaque);
 if(c.mode==1)need(p->getState(c.stream)==kResultOk&&!c.stream->bytes.empty(),"IComponent getState failed");
}

int main(int argc,char **argv){
 need(argc==2,"usage: release-vst3-state /abs/CHIMERA.so");
 auto *so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);need(so,"module load failed");
 auto init=reinterpret_cast<bool(*)(void*)>(dlsym(so,"ModuleEntry"));
 auto factory=reinterpret_cast<IPluginFactory*(*)()>(dlsym(so,"GetPluginFactory"));
 auto exit_module=reinterpret_cast<bool(*)()>(dlsym(so,"ModuleExit"));
 need(init&&factory&&exit_module&&init(so),"entry failed");auto *f=factory();need(f,"factory missing");
 PClassInfo cls{};bool found=false;
 for(int i=0;i<f->countClasses();i++)if(f->getClassInfo(i,&cls)==kResultOk&&std::strcmp(cls.category,kVstAudioEffectClass)==0){found=true;break;}
 need(found,"audio component class missing");
 Host h;
 std::puts("rate,block,state_bytes,param_count,target_normalized,controller_after_load,controller_sync_status,default_rms,automated_rms,restored_rms,exact_from_frame,failed_read_unchanged");
 for(const auto &fmt:{std::pair{44100,64},std::pair{48000,128},std::pair{96000,512}}){
  Stream stream;Config original{},changed{1,&stream,0,0,{}};
  auto play=[&](Config &cfg){return run(f,cls,h,fmt.first,fmt.second,true,setup_state,&cfg,save_after,cfg.mode==1?&cfg.changes:nullptr).output;};
  const auto exact=[](const auto &a,const auto &b){return a.size()==b.size()&&!std::memcmp(a.data(),b.data(),a.size()*sizeof(float));};
  auto baseline=play(original),set=play(changed);
  Config loaded{2,&stream,changed.target,0,{}};auto restored=play(loaded);
  need(!exact(baseline,set)&&!exact(baseline,restored),"neither queued nor restored gain changed audio");
  size_t mismatch=0;
  for(size_t i=0;i<set.size();i++)if(std::memcmp(&set[i],&restored[i],sizeof(float))!=0)mismatch=i+1;
  need(mismatch<static_cast<size_t>(fmt.first*.03),"change and restore differ after expected smoothing window");
  stream.fail=true;Config failed{3,&stream,changed.target,0,{}};auto failed_output=play(failed);
  need(exact(baseline,failed_output),"failed load changed audio");
  const auto rms=[](const auto &s){double q=0;for(auto x:s)q+=static_cast<double>(x)*x;return std::sqrt(q/s.size());};
  need(rms(set)<rms(baseline),"lower Gain did not reduce RMS");
  std::printf("%d,%d,%zu,%d,%.9f,%.9f,%d,%.9f,%.9f,%.9f,%zu,yes\n",fmt.first,fmt.second,stream.bytes.size(),changed.params,changed.target,loaded.controllerAfterLoad,loaded.syncStatus,rms(baseline),rms(set),rms(restored),mismatch);
 }
 f->release();need(exit_module(),"module exit failed");need(dlclose(so)==0,"unload failed");
}
