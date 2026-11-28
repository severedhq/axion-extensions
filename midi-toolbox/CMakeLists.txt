# SPDX-FileCopyrightText: 2026 Severed Inc.
# SPDX-License-Identifier: MIT

cmake_minimum_required(VERSION 3.20)
project(midi-toolbox VERSION 1.0.4 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Builds the device's LV2 bundle into ${CMAKE_CURRENT_BINARY_DIR}/midi-toolbox.lv2
# (binary + turtle files). `make package` puts it into the extension folder.

find_package(PkgConfig REQUIRED)
pkg_check_modules(LV2 REQUIRED lv2)

# =============================================================================
# The LV2 plugin
# =============================================================================
# src/midi_toolbox_core.cpp is the host-agnostic core; src/midi_toolbox_lv2.cpp
# is the LV2 plugin around it.
set(MIDI_TOOLBOX_BUNDLE_DIR ${CMAKE_CURRENT_BINARY_DIR}/midi-toolbox.lv2)

add_library(midi-toolbox-lv2 MODULE
    src/midi_toolbox_lv2.cpp
    src/midi_toolbox_core.cpp
)

target_include_directories(midi-toolbox-lv2 PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include
    ${LV2_INCLUDE_DIRS}
)

# The binary has to load on Axion whatever machine built it: it needs only
# libc and libm and exports lv2_descriptor alone. The plugin uses no part of
# the C++ runtime (no exceptions, RTTI, operator new or iostreams), so
# libstdc++ is not linked at all, and libgcc only statically; -z defs makes
# the link fail if a change ever needs more (then link -static-libstdc++
# rather than depend on a shared one). Baseline x86-64: the work is a few
# table lookups per note, nothing that needs a newer instruction set.
target_compile_options(midi-toolbox-lv2 PRIVATE
    -Wall -Wextra -Wpedantic
    -O2
    -fPIC
    -fno-exceptions
    -fno-rtti
    -fno-threadsafe-statics
)

target_link_options(midi-toolbox-lv2 PRIVATE
    -nodefaultlibs
    -Wl,--as-needed
    -Wl,-z,defs
)
target_link_libraries(midi-toolbox-lv2 PRIVATE m c gcc)

set_target_properties(midi-toolbox-lv2 PROPERTIES
    PREFIX ""
    OUTPUT_NAME "midi-toolbox"
    LIBRARY_OUTPUT_DIRECTORY ${MIDI_TOOLBOX_BUNDLE_DIR}
    CXX_VISIBILITY_PRESET hidden
    VISIBILITY_INLINES_HIDDEN ON
)

# Drop the .comment section: it only names the toolchain that built the binary.
add_custom_command(TARGET midi-toolbox-lv2 POST_BUILD
    COMMAND ${CMAKE_OBJCOPY} --remove-section=.comment $<TARGET_FILE:midi-toolbox-lv2>)

# The bundle's turtle files beside the binary, so the build directory holds a
# complete bundle (what the tests load and the package copies).
foreach(TTL manifest.ttl midi-toolbox.ttl)
    configure_file(lv2/midi-toolbox.lv2/${TTL} ${MIDI_TOOLBOX_BUNDLE_DIR}/${TTL} COPYONLY)
endforeach()

# =============================================================================
# Testing
# =============================================================================
if(BUILD_TESTING)
    enable_testing()
    add_subdirectory(tests)
endif()
