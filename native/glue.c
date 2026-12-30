// The few calls that src/wasm.ts needs, with plain numbers and pointers going in and out.

#include <emscripten.h>
#include <withbones/sprite.h>

static wb_mesh_t* mesh;

EMSCRIPTEN_KEEPALIVE wb_sprite_t* bones_new(void) { return wb_sprite_alloc(); }
// A file can have a scale of its own, but here the page's CSS decides the size.
EMSCRIPTEN_KEEPALIVE bool bones_load(wb_sprite_t* sprite, const char* text)
{
  if (wb_sprite_load(sprite, text) == NULL) return false;
  wb_sprite_set_scale(sprite, 1);
  return true;
}

EMSCRIPTEN_KEEPALIVE const char* bones_error(wb_sprite_t* sprite) { return wb_sprite_get_load_error(sprite); }
EMSCRIPTEN_KEEPALIVE const char* bones_image(wb_sprite_t* sprite) { return wb_sprite_get_image_file(sprite); }
EMSCRIPTEN_KEEPALIVE float bones_length(wb_sprite_t* sprite, const char* name) { return wb_sprite_get_animation_length(sprite, name); }

// Returns the number of vertices. The arrays below are for this pose, until the next one.
EMSCRIPTEN_KEEPALIVE int bones_pose(wb_sprite_t* sprite, const char* name, float time)
{
  wb_sprite_reset_animation_selection(sprite, name);
  wb_sprite_set_time(sprite, time);
  mesh = wb_sprite_render_to_mesh(sprite);
  return wb_mesh_vertex_count(mesh);
}

EMSCRIPTEN_KEEPALIVE const void* bones_positions(void) { return wb_mesh_get_positions(mesh); }
EMSCRIPTEN_KEEPALIVE const void* bones_uvs(void) { return wb_mesh_get_uvs(mesh); }
EMSCRIPTEN_KEEPALIVE const void* bones_colours(void) { return wb_mesh_get_colours(mesh); }
