# The experiments page. `make serve` builds it and serves it on BIND, which has to be an address of this machine.
EMCC ?= $(or $(shell command -v emcc),/usr/lib/emscripten/emcc)
BIND ?= 127.0.0.1
PORT ?= 8766

bones := vendor/withbones
out := build/experiments
names := bonecurl sunbinder thegrind
sources := experiments/glue.c $(wildcard $(bones)/src/sprite/*.c) $(bones)/src/tools/matrix.c
pages := $(out)/index.html $(out)/with-bones.js

.PHONY: all serve clean
all: $(out)/withbones.mjs $(pages) $(names:%=$(out)/%.json) $(names:%=$(out)/%.png)

$(out)/withbones.mjs: $(sources) Makefile
	@mkdir -p $(@D)
	$(EMCC) -Oz -flto -DWB_MESH_ONLY -I$(bones)/include -I$(bones)/src/include $(sources) \
	  -sMODULARIZE -sEXPORT_ES6 -sALLOW_MEMORY_GROWTH -sENVIRONMENT=web -sFILESYSTEM=0 \
	  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=stringToNewUTF8,UTF8ToString,HEAPF32 -o $@

$(pages): $(out)/%: experiments/%
	@mkdir -p $(@D)
	cp $< $@

$(out)/%.json: $(bones)/samples/%.json
	@mkdir -p $(@D)
	cp $< $@

# The images are in Git LFS. This gets the real ones even if the checkout only has pointers.
$(out)/%.png: $(bones)/samples/%.png
	@mkdir -p $(@D)
	cd $(bones) && git lfs smudge < samples/$*.png > $(abspath $@).part
	mv $@.part $@

serve: all
	python3 -m http.server $(PORT) --bind $(BIND) --directory $(out)

clean:
	rm -rf build
