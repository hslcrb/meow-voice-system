// A Linux headless host scan of the actual shipped binaries; no audio graph or GUI.
#include <clap/clap.h>
#include <pluginterfaces/base/ipluginbase.h>
#include <dlfcn.h>
#include <cstdlib>
#include <iostream>

static void require(bool ok, const char* reason) {
    if (!ok) {
        std::cerr << reason << '\n';
        std::exit(1);
    }
}
static void* library(const char* path) {
    void* handle = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!handle) {
        std::cerr << dlerror() << '\n';
        std::exit(1);
    }
    return handle;
}

int main(int argc, char** argv) {
    require(argc == 3, "usage: plugin-factory-smoke /abs/plugin.clap /abs/plugin.so");
    {
        auto handle = library(argv[1]);
        auto entry = static_cast<const clap_plugin_entry_t*>(dlsym(handle, "clap_entry"));
        require(entry && clap_version_is_compatible(entry->clap_version), "missing/incompatible CLAP entry");
        require(entry->init(argv[1]), "CLAP init failed");
        auto factory = static_cast<const clap_plugin_factory_t*>(entry->get_factory(CLAP_PLUGIN_FACTORY_ID));
        require(factory, "CLAP factory missing");
        const auto count = factory->get_plugin_count(factory);
        require(count > 0, "no CLAP plugin");
        for (uint32_t i = 0; i < count; ++i) {
            const auto* info = factory->get_plugin_descriptor(factory, i);
            require(info && info->id && *info->id && info->name && *info->name, "invalid CLAP descriptor");
            std::cout << "CLAP: " << info->id << " / " << info->name << '\n';
        }
        entry->deinit();
        require(dlclose(handle) == 0, "CLAP unload failed");
    }
    {
        auto handle = library(argv[2]);
        auto entry = reinterpret_cast<bool(*)(void*)>(dlsym(handle, "ModuleEntry"));
        auto factory_fn = reinterpret_cast<Steinberg::IPluginFactory*(*)()>(dlsym(handle, "GetPluginFactory"));
        auto exit = reinterpret_cast<bool(*)()>(dlsym(handle, "ModuleExit"));
        require(entry && factory_fn && exit && entry(handle), "VST3 entry failed");
        auto factory = factory_fn();
        require(factory && factory->countClasses() > 0, "no VST3 classes");
        for (int i = 0; i < factory->countClasses(); ++i) {
            Steinberg::PClassInfo info{};
            require(factory->getClassInfo(i, &info) == Steinberg::kResultOk && info.name[0], "invalid VST3 class");
            std::cout << "VST3: " << info.category << " / " << info.name << '\n';
        }
        factory->release();
        require(exit(), "VST3 exit failed");
        require(dlclose(handle) == 0, "VST3 unload failed");
    }
}
