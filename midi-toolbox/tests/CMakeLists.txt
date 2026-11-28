# SPDX-FileCopyrightText: 2026 Severed Inc.
# SPDX-License-Identifier: MIT

cmake_minimum_required(VERSION 3.20)

# The plugin's source compiled into the test (avoids dlopen, and lets the test
# reach the core inside an instance); test_package.py loads the built binary.
add_executable(midi-toolbox-tests
    test_midi_toolbox.cpp
    ${CMAKE_CURRENT_SOURCE_DIR}/../src/midi_toolbox_lv2.cpp
    ${CMAKE_CURRENT_SOURCE_DIR}/../src/midi_toolbox_core.cpp
)

target_include_directories(midi-toolbox-tests PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/../include
    ${LV2_INCLUDE_DIRS}
)

target_compile_options(midi-toolbox-tests PRIVATE
    -Wall -Wextra -Wpedantic
    -g -O0
)

# The velocity curve's reference points (the panel draws the same curve).
target_compile_definitions(midi-toolbox-tests PRIVATE
    VELOCITY_REFERENCE_JSON="${CMAKE_CURRENT_SOURCE_DIR}/velocity_reference.json")

add_test(NAME MidiToolboxTests COMMAND midi-toolbox-tests)

# The core builds with no host or LV2 header on the include path: it is meant
# to be wrapped by any host.
add_library(midi-toolbox-core-standalone OBJECT
    ${CMAKE_CURRENT_SOURCE_DIR}/../src/midi_toolbox_core.cpp
)
target_include_directories(midi-toolbox-core-standalone PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/../include)
target_compile_options(midi-toolbox-core-standalone PRIVATE -Wall -Wextra -Wpedantic -Werror)

# Manifest, ttl, presets and the shipped binary (its exports and what it
# links against) agree.
find_package(Python3 COMPONENTS Interpreter REQUIRED)
add_test(NAME MidiToolboxPackage COMMAND ${Python3_EXECUTABLE}
    ${CMAKE_CURRENT_SOURCE_DIR}/test_package.py
    ${CMAKE_CURRENT_SOURCE_DIR}/.. ${MIDI_TOOLBOX_BUNDLE_DIR})
