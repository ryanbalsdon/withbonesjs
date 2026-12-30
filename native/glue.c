// The few calls that src/wasm.ts needs, with plain numbers and pointers going in and out. The main one is
// bones_pose, which turns a sprite and a time into triangles.

#include <emscripten.h>
#include <withbones/edit.h>
#include <withbones/sprite.h>

// The last pose. It belongs to its sprite.
static wb_mesh_t* mesh;

// ---- Load ----

EMSCRIPTEN_KEEPALIVE wb_sprite_t* bones_new(void)
{
  return wb_sprite_alloc();
}

EMSCRIPTEN_KEEPALIVE void bones_free(wb_sprite_t* sprite)
{
  wb_sprite_free(sprite);
}

EMSCRIPTEN_KEEPALIVE bool bones_load(wb_sprite_t* sprite, const char* text)
{
  if (wb_sprite_load(sprite, text) == NULL) return false;
  // A file can have a scale of its own, but here the page's CSS decides the size.
  wb_sprite_set_scale(sprite, 1);
  return true;
}

EMSCRIPTEN_KEEPALIVE const char* bones_error(const wb_sprite_t* sprite)
{
  return wb_sprite_get_load_error(sprite);
}

// ---- Pose ----

// Returns the number of vertices. The arrays below are for this pose, until the next one.
EMSCRIPTEN_KEEPALIVE int bones_pose(wb_sprite_t* sprite, const char* animation, float time)
{
  wb_sprite_reset_animation_selection(sprite, animation);
  wb_sprite_set_time(sprite, time);
  mesh = wb_sprite_render_to_mesh(sprite);
  return wb_mesh_vertex_count(mesh);
}

EMSCRIPTEN_KEEPALIVE const wb_vertex_t* bones_positions(void)
{
  return wb_mesh_get_positions(mesh);
}

EMSCRIPTEN_KEEPALIVE const wb_uv_t* bones_uvs(void)
{
  return wb_mesh_get_uvs(mesh);
}

EMSCRIPTEN_KEEPALIVE const wb_colour_t* bones_colours(void)
{
  return wb_mesh_get_colours(mesh);
}

// ---- What is in the file ----

EMSCRIPTEN_KEEPALIVE const char* bones_image_file(const wb_sprite_t* sprite)
{
  return wb_sprite_get_image_file(sprite);
}

EMSCRIPTEN_KEEPALIVE float bones_image_width(const wb_sprite_t* sprite)
{
  return wb_sprite_get_image_size(sprite).width;
}

EMSCRIPTEN_KEEPALIVE float bones_image_height(const wb_sprite_t* sprite)
{
  return wb_sprite_get_image_size(sprite).height;
}

EMSCRIPTEN_KEEPALIVE float bones_frame_width(const wb_sprite_t* sprite)
{
  return wb_sprite_get_frame_size(sprite).width;
}

EMSCRIPTEN_KEEPALIVE float bones_frame_height(const wb_sprite_t* sprite)
{
  return wb_sprite_get_frame_size(sprite).height;
}

EMSCRIPTEN_KEEPALIVE int bones_animation_count(const wb_sprite_t* sprite)
{
  return wb_sprite_animation_count(sprite);
}

EMSCRIPTEN_KEEPALIVE const char* bones_animation_name(const wb_sprite_t* sprite, int index)
{
  return wb_sprite_animation_name(sprite, index);
}

EMSCRIPTEN_KEEPALIVE float bones_animation_length(wb_sprite_t* sprite, const char* name)
{
  return wb_sprite_get_animation_length(sprite, name);
}

EMSCRIPTEN_KEEPALIVE bool bones_is_looping(const wb_sprite_t* sprite, const char* name)
{
  return wb_sprite_is_animation_looping(sprite, name);
}
