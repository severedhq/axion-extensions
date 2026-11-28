# SPDX-FileCopyrightText: 2026 Severed Inc.
# SPDX-License-Identifier: MIT

# MIDI Toolbox: build and test the LV2 plugin, then put the extension folder
# together and zip it.
#
#   make           build the LV2 bundle (build/midi-toolbox.lv2)
#   make test      build, then run the tests
#   make package   test, then write dist/com.severedinc.midi-toolbox/ and
#                  dist/com.severedinc.midi-toolbox-<version>.zip
#   make clean     remove build/ and dist/

ID      := $(shell python3 -c "import json; print(json.load(open('extension.json'))['id'])")
VERSION := $(shell python3 -c "import json; print(json.load(open('extension.json'))['version'])")
DEVICE  := MIDI Toolbox
BUILD   := build
DIST    := dist
OUT     := $(DIST)/$(ID)

.PHONY: all test package clean

all:
	cmake -S . -B $(BUILD) -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=ON
	cmake --build $(BUILD) --parallel

test: all
	ctest --test-dir $(BUILD) --output-on-failure

# The zip's layout: extension.json at the root, the device folder under
# Devices/, its presets in presets/ and its LV2 bundle beside its manifest.
package: test
	rm -rf "$(OUT)" "$(DIST)/$(ID)-$(VERSION).zip"
	mkdir -p "$(OUT)/Devices/$(DEVICE)"
	cp extension.json image.png LICENSE "$(OUT)/"
	cp README-player.md "$(OUT)/README.md"
	cp -R device/manifest.json device/ui device/presets "$(OUT)/Devices/$(DEVICE)/"
	cp -R $(BUILD)/midi-toolbox.lv2 "$(OUT)/Devices/$(DEVICE)/"
	python3 zip-extension.py "$(OUT)" "$(DIST)/$(ID)-$(VERSION).zip"
	@echo "$(OUT)/"
	@echo "$(DIST)/$(ID)-$(VERSION).zip"

clean:
	rm -rf $(BUILD) $(DIST)
