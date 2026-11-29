// Offline host probe for the public Linux RC 1 CLAP. No system audio, MIDI interface or UI.
#include <clap/entry.h>
#include <clap/factory/plugin-factory.h>
#include <clap/ext/audio-ports.h>
#include <clap/ext/note-ports.h>
#include <clap/ext/thread-check.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <dlfcn.h>
#include <limits>
#include <fstream>
#include <string>
#include <thread>
#include <vector>

static void need(bool b, const char *m) { if(!b){std::fprintf(stderr,"%s\n",m);std::exit(1);} }
struct Context { std::thread::id main; std::atomic_bool callback=false; };
static thread_local bool audio=false;
static bool CLAP_ABI main_thread(const clap_host_t *h){return std::this_thread::get_id()==static_cast<Context*>(h->host_data)->main;}
static bool CLAP_ABI audio_thread(const clap_host_t *){return audio;}
static const clap_host_thread_check_t threads{main_thread,audio_thread};
static const void * CLAP_ABI extension(const clap_host_t *,const char *id){return std::strcmp(id,CLAP_EXT_THREAD_CHECK)==0?&threads:nullptr;}
static void CLAP_ABI noop(const clap_host_t *){}
static void CLAP_ABI request_callback(const clap_host_t *h){static_cast<Context*>(h->host_data)->callback=true;}
struct EventList { std::vector<const clap_event_header_t *> content; };
static uint32_t CLAP_ABI count(const clap_input_events_t *list){return static_cast<EventList *>(list->ctx)->content.size();}
static const clap_event_header_t * CLAP_ABI get(const clap_input_events_t *list,uint32_t i){auto &a=static_cast<EventList *>(list->ctx)->content;return i<a.size()?a[i]:nullptr;}
static bool CLAP_ABI push(const clap_output_events_t *,const clap_event_header_t *){return true;}
struct Result{std::vector<float> output;size_t blocks{};};
static Result render(const clap_plugin_factory_t *f,const char *id,const clap_host_t *h,int rate,uint32_t block,bool send,bool midi,void (*configure)(const clap_plugin_t *,void *)=nullptr,void *data=nullptr) {
 auto *p=f->create_plugin(f,h,id);need(p,"create_plugin failed");need(p->init(p),"plugin init failed");
 if(configure)configure(p,data);
 auto *ports=static_cast<const clap_plugin_audio_ports_t*>(p->get_extension(p,CLAP_EXT_AUDIO_PORTS));
 auto *note=static_cast<const clap_plugin_note_ports_t*>(p->get_extension(p,CLAP_EXT_NOTE_PORTS));
 clap_audio_port_info_t out{};clap_note_port_info_t notes{};
 need(ports&&ports->count(p,true)==0&&ports->count(p,false)==1&&ports->get(p,0,false,&out),"unexpected audio ports");
 need(out.channel_count==2,"expected default stereo layout");
 need(note&&note->count(p,true)==1&&note->get(p,0,true,&notes),"missing note input");
 need(notes.supported_dialects&(midi?CLAP_NOTE_DIALECT_MIDI:CLAP_NOTE_DIALECT_CLAP),"event dialect not supported");
 need(p->activate(p,rate,1,block),"activate failed");
 const size_t frames=static_cast<size_t>(std::lround(rate*.45)), on1=block+17,off1=static_cast<size_t>(rate*.15),on2=static_cast<size_t>(rate*.20),off2=static_cast<size_t>(rate*.33);
 struct Cue {size_t frame;uint16_t key;bool on;int id;};
 const Cue cue[]={{on1,60,true,1},{off1,60,false,1},{on2,67,true,2},{off2,67,false,2}};
 Result result{std::vector<float>(frames),0};
 std::thread t([&]{
   audio=true;need(p->start_processing(p),"start_processing failed");
   std::vector<float> left(block),right(block);float *pointers[]={left.data(),right.data()};
   for(size_t pos=0;pos<frames;pos+=block){
     uint32_t n=static_cast<uint32_t>(std::min<size_t>(block,frames-pos));
     std::fill(left.begin(),left.end(),std::numeric_limits<float>::quiet_NaN());std::fill(right.begin(),right.end(),std::numeric_limits<float>::quiet_NaN());
     clap_event_note_t ns[4]{};clap_event_midi_t ms[4]{};EventList list{};
     if(send) for(size_t i=0;i<4;i++) if(cue[i].frame>=pos&&cue[i].frame<pos+n){
       auto time=static_cast<uint32_t>(cue[i].frame-pos);
       if(midi){
         ms[i].header={sizeof(ms[i]),time,CLAP_CORE_EVENT_SPACE_ID,CLAP_EVENT_MIDI,0};
         ms[i].port_index=0;ms[i].data[0]=cue[i].on?0x90:0x80;ms[i].data[1]=cue[i].key;ms[i].data[2]=cue[i].on?102:0;list.content.push_back(&ms[i].header);
       }else{
         ns[i].header={sizeof(ns[i]),time,CLAP_CORE_EVENT_SPACE_ID,static_cast<uint16_t>(cue[i].on?CLAP_EVENT_NOTE_ON:CLAP_EVENT_NOTE_OFF),0};
         ns[i].note_id=cue[i].id;ns[i].port_index=0;ns[i].channel=0;ns[i].key=cue[i].key;ns[i].velocity=cue[i].on?.8:0.;list.content.push_back(&ns[i].header);
       }
     }
     const clap_input_events_t in{&list,count,get};const clap_output_events_t events{nullptr,push};
     clap_audio_buffer_t b{pointers,nullptr,2,0,0};
     const clap_process_t pr{static_cast<int64_t>(pos),n,nullptr,nullptr,&b,0,1,&in,&events};
     auto status=p->process(p,&pr);need(status>=CLAP_PROCESS_CONTINUE&&status<=CLAP_PROCESS_SLEEP,"process failed");
     for(uint32_t j=0;j<n;j++){need(std::isfinite(left[j])&&std::isfinite(right[j]),"nonfinite or untouched sample");need(left[j]==right[j],"stereo differs");result.output[pos+j]=left[j];}
     result.blocks++;
   }
   p->reset(p);p->stop_processing(p);audio=false;
 });
 t.join();
 p->deactivate(p);if(static_cast<Context*>(h->host_data)->callback.exchange(false))p->on_main_thread(p);p->destroy(p);
 return result;
}
int main(int argc,char **argv){
 need(argc==2||argc==3,"usage: release-clap-process /abs/CHIMERA.clap [output-dir]");
 void *so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);if(!so){std::fprintf(stderr,"%s\n",dlerror());return 1;}
 auto *entry=static_cast<const clap_plugin_entry_t*>(dlsym(so,"clap_entry"));need(entry&&clap_version_is_compatible(entry->clap_version)&&entry->init(argv[1]),"entry/version/init failed");
 auto *f=static_cast<const clap_plugin_factory_t*>(entry->get_factory(CLAP_PLUGIN_FACTORY_ID));need(f&&f->get_plugin_count(f)==1,"missing or unexpected factory");
 auto *d=f->get_plugin_descriptor(f,0);need(d&&std::strcmp(d->id,"com.github.jamesondh.chimera")==0,"unexpected ID");
 Context ctx{std::this_thread::get_id()};const clap_host_t h{CLAP_VERSION,&ctx,"MVS offline smoke","MVS","https://github.com/hslcrb/meow-voice-system","0.1",extension,noop,noop,request_callback};
 size_t total=0;
 std::printf("rate,block,dialect,frames,process_calls,first_difference_frame,control_peak,peak,rms\n");
 for(int rate:{16000,32000,44100,48000,96000})for(uint32_t block:{64,128,512})for(bool midi:{false,true}){
   auto c=render(f,d->id,&h,rate,block,false,midi), a=render(f,d->id,&h,rate,block,true,midi);
   need(c.output.size()==a.output.size(),"size mismatch");
   if(argc==3&&!midi){
     auto filename=std::string(argv[2])+"/"+std::to_string(rate)+"-"+std::to_string(block)+".f32";
     std::ofstream dump(filename,std::ios::binary);dump.write(reinterpret_cast<const char *>(a.output.data()),a.output.size()*sizeof(float));need(static_cast<bool>(dump),"trace write failed");
   }
   double peak=0,control_peak=0,sq=0;size_t start=a.output.size();
   for(size_t i=0;i<a.output.size();i++){
     peak=std::max(peak,std::abs(static_cast<double>(a.output[i])));
     control_peak=std::max(control_peak,std::abs(static_cast<double>(c.output[i])));
     sq+=static_cast<double>(a.output[i])*a.output[i];
     if(start==a.output.size()&&std::abs(a.output[i]-c.output[i])>1e-4)start=i;
   }
   if(rate<32000){need(peak==0.0&&start==a.output.size(),"expected silent fallback below 32 kHz");}
   else {need(peak>.001&&peak<=1.0,"unexpected voiced peak");
     need(start>=block+17&&start<block+17+static_cast<size_t>(rate*.10),"audio onset not in expected window");}
   need(control_peak<.001,"no-note control not quiet");
   std::printf("%d,%u,%s,%zu,%zu,%zu,%.9f,%.9f,%.9f\n",rate,block,midi?"midi1":"clap-note",a.output.size(),a.blocks,start,control_peak,peak,std::sqrt(sq/a.output.size()));
   total++;
 }
 need(total==30,"matrix incomplete");entry->deinit();need(dlclose(so)==0,"unload failed");
 return 0;
}
