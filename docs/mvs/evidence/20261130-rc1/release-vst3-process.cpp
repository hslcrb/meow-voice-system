// Offline probe against the published VST3 component, not Steinberg's validator or a DAW.
#include <pluginterfaces/base/ipluginbase.h>
#include <pluginterfaces/vst/ivstcomponent.h>
#include <pluginterfaces/vst/ivstaudioprocessor.h>
#include <pluginterfaces/vst/ivstevents.h>
#include <pluginterfaces/vst/ivsthostapplication.h>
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
using namespace Steinberg;
using namespace Steinberg::Vst;
static void need(bool ok,const char *what){if(!ok){std::fprintf(stderr,"%s\n",what);std::exit(1);}}
static bool same(const TUID a,const TUID b){return std::memcmp(a,b,16)==0;}
struct Host final:IHostApplication{
 std::atomic<uint32> refs{1};
 tresult PLUGIN_API queryInterface(const TUID id,void **out)override{
   *out=nullptr;if(!same(id,INLINE_UID_OF(FUnknown))&&!same(id,INLINE_UID_OF(IHostApplication)))return kNoInterface;
   *out=static_cast<IHostApplication*>(this);addRef();return kResultOk;
 }
 uint32 PLUGIN_API addRef()override{return ++refs;}
 uint32 PLUGIN_API release()override{return --refs;}
 tresult PLUGIN_API getName(String128 name)override{
   const char *s="MVS offline probe";
   for(size_t i=0;i<=std::strlen(s);i++)name[i]=s[i];
   return kResultOk;
 }
 tresult PLUGIN_API createInstance(TUID,TUID,void **p)override{*p=nullptr;return kNoInterface;}
};
struct Events final:IEventList{
 std::atomic<uint32> refs{1};std::vector<Event> items;
 tresult PLUGIN_API queryInterface(const TUID id,void **out)override{
   *out=nullptr;if(!same(id,INLINE_UID_OF(FUnknown))&&!same(id,INLINE_UID_OF(IEventList)))return kNoInterface;
   *out=static_cast<IEventList*>(this);addRef();return kResultOk;
 }
 uint32 PLUGIN_API addRef()override{return ++refs;}
 uint32 PLUGIN_API release()override{return --refs;}
 int32 PLUGIN_API getEventCount()override{return static_cast<int32>(items.size());}
 tresult PLUGIN_API getEvent(int32 i,Event& e)override{if(i<0||i>=getEventCount())return kInvalidArgument;e=items[i];return kResultOk;}
 tresult PLUGIN_API addEvent(Event& e)override{items.push_back(e);return kResultOk;}
};
struct Result{std::vector<float> output;size_t blocks{};};
static Result run(IPluginFactory *f,const PClassInfo &cls,Host &host,int rate,int block,bool send,void (*configure)(IComponent *,void *)=nullptr,void *cfg=nullptr,void (*after)(IComponent *,void *)=nullptr,IParameterChanges *changes=nullptr){
 void *raw=nullptr;need(f->createInstance(cls.cid,INLINE_UID_OF(IComponent),&raw)==kResultOk&&raw,"create IComponent failed");
 auto *p=static_cast<IComponent*>(raw);
 need(p->initialize(&host)==kResultOk,"initialize failed");
 if(configure)configure(p,cfg);
 raw=nullptr;need(p->queryInterface(INLINE_UID_OF(IAudioProcessor),&raw)==kResultOk&&raw,"query IAudioProcessor failed");
 auto *proc=static_cast<IAudioProcessor*>(raw);
 need(p->getBusCount(kAudio,kInput)==0&&p->getBusCount(kAudio,kOutput)==1&&p->getBusCount(kEvent,kInput)==1,"unexpected buses");
 BusInfo bi{};need(p->getBusInfo(kAudio,kOutput,0,bi)==kResultOk&&bi.channelCount==2,"default output is not stereo");
 SpeakerArrangement stereo=SpeakerArr::kStereo,out=0;
 need(proc->setBusArrangements(nullptr,0,&stereo,1)==kResultOk&&proc->getBusArrangement(kOutput,0,out)==kResultOk&&out==stereo,"stereo negotiation failed");
 need(proc->canProcessSampleSize(kSample32)==kResultOk,"Float32 unsupported");
 ProcessSetup setup{kOffline,kSample32,block,static_cast<double>(rate)};
 need(proc->setupProcessing(setup)==kResultOk,"setupProcessing failed");
 need(p->activateBus(kAudio,kOutput,0,true)==kResultOk&&p->activateBus(kEvent,kInput,0,true)==kResultOk,"activateBus failed");
 need(p->setActive(true)==kResultOk,"setActive failed");
 const size_t frames=static_cast<size_t>(std::lround(rate*.45));
 struct Cue{size_t frame;int16 key;bool on;int id;};
 const Cue cues[]={{static_cast<size_t>(block+17),60,true,1},{static_cast<size_t>(rate*.15),60,false,1},{static_cast<size_t>(rate*.20),67,true,2},{static_cast<size_t>(rate*.33),67,false,2}};
 Result result{std::vector<float>(frames),0};
 std::thread audio([&]{
   need(proc->setProcessing(true)==kResultOk,"setProcessing true failed");
   std::vector<float> left(block),right(block);float *channels[]={left.data(),right.data()};
   for(size_t pos=0;pos<frames;pos+=block){
     auto n=static_cast<int>(std::min<size_t>(block,frames-pos));
     std::fill(left.begin(),left.end(),std::numeric_limits<float>::quiet_NaN()); std::fill(right.begin(),right.end(),std::numeric_limits<float>::quiet_NaN());
     Events events;
     if(send)for(const auto &cue:cues)if(cue.frame>=pos&&cue.frame<pos+n){
       Event e{};e.sampleOffset=static_cast<int32>(cue.frame-pos);e.ppqPosition=cue.frame*2.0/rate;
       if(cue.on){e.type=Event::kNoteOnEvent;e.noteOn={0,cue.key,0.f,.8f,0,cue.id};}
       else{e.type=Event::kNoteOffEvent;e.noteOff={0,cue.key,0.f,cue.id,0.f};}
       events.addEvent(e);
     }
     AudioBusBuffers b;b.numChannels=2;b.channelBuffers32=channels;
     ProcessData d;d.processMode=kOffline;d.numSamples=n;d.numOutputs=1;d.outputs=&b;d.inputEvents=&events;d.inputParameterChanges=pos==0?changes:nullptr;
     need(proc->process(d)==kResultOk,"process failed");
     for(int i=0;i<n;i++){need(std::isfinite(left[i])&&std::isfinite(right[i]),"nonfinite or unwritten output");need(left[i]==right[i],"unequal stereo buffers");result.output[pos+i]=left[i];}
     result.blocks++;
   }
   need(proc->setProcessing(false)==kResultOk,"setProcessing false failed");
 });
 audio.join();
 need(p->setActive(false)==kResultOk,"setActive false failed");
 if(after)after(p,cfg);
 proc->release();need(p->terminate()==kResultOk,"terminate failed");p->release();
 return result;
}
int main(int argc,char **argv){
 need(argc==2||argc==3,"usage: release-vst3-process /absolute/CHIMERA.so [output-dir]");
 void *so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);if(!so){std::fprintf(stderr,"%s\n",dlerror());return 1;}
 auto init=reinterpret_cast<bool(*)(void*)>(dlsym(so,"ModuleEntry"));
 auto factory=reinterpret_cast<IPluginFactory*(*)()>(dlsym(so,"GetPluginFactory"));
 auto finish=reinterpret_cast<bool(*)()>(dlsym(so,"ModuleExit"));
 need(init&&factory&&finish&&init(so),"module entry failed");
 auto *f=factory();need(f,"factory missing");PClassInfo cls{};bool found=false;
 for(int i=0;i<f->countClasses();i++)if(f->getClassInfo(i,&cls)==kResultOk&&std::strcmp(cls.category,kVstAudioEffectClass)==0){found=true;break;}
 need(found,"audio component class missing");Host h;
 std::puts("rate,block,frames,process_calls,first_difference_frame,control_peak,peak,rms");
 for(int rate:{16000,32000,44100,48000,96000})for(int block:{64,128,512}){
   auto c=run(f,cls,h,rate,block,false),a=run(f,cls,h,rate,block,true);
   need(c.output.size()==a.output.size(),"paired size mismatch");
   if(argc==3){
     auto filename=std::string(argv[2])+"/"+std::to_string(rate)+"-"+std::to_string(block)+".f32";
     std::ofstream dump(filename,std::ios::binary);dump.write(reinterpret_cast<const char *>(a.output.data()),a.output.size()*sizeof(float));need(static_cast<bool>(dump),"trace write failed");
   }
   double peak=0,quiet=0,sq=0;size_t first=a.output.size();
   for(size_t i=0;i<a.output.size();i++){
     peak=std::max(peak,std::abs(static_cast<double>(a.output[i])));quiet=std::max(quiet,std::abs(static_cast<double>(c.output[i])));sq+=static_cast<double>(a.output[i])*a.output[i];
     if(first==a.output.size()&&std::abs(a.output[i]-c.output[i])>1e-4)first=i;
   }
   need(quiet==0,"no-event control is not silent");
   if(rate<32000)need(peak==0&&first==a.output.size(),"16 kHz fallback not silent");
   else{need(peak>.001&&peak<=1.0,"voiced signal absent or clipped");need(first>=static_cast<size_t>(block+17)&&first<static_cast<size_t>(block+17+rate*.10),"onset out of range");}
   std::printf("%d,%d,%zu,%zu,%zu,%.9f,%.9f,%.9f\n",rate,block,a.output.size(),a.blocks,first,quiet,peak,std::sqrt(sq/a.output.size()));
 }
 f->release();need(finish()&&dlclose(so)==0,"module exit failed");
 return 0;
}
