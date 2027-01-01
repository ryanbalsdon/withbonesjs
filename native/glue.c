// The few calls that src/wasm.ts needs, with plain numbers and pointers going in and out. The main one is
// bones_pose, which turns a sprite and a time into triangles.

#include <emscripten.h>
#include <withbones/edit.h>
#include <withbones/sprite.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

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

// ---- What was drawn ----
//
// Each element keeps a copy of the triangles it was last drawn with. Most frames change little that anyone could see,
// and finding out where is much faster than drawing everything again.

typedef struct {
  float left, bottom, right, top;
} box_t;

typedef struct {
  wb_vertex_t* positions;
  wb_uv_t* uvs;
  wb_colour_t* colours;
  int count, capacity;
  box_t changed;
} drawn_t;

// Colours go from 0 to 1, and the screen has 256 steps.
static const float same_colour = 1.0f / 256;
static const box_t nowhere = {INFINITY, INFINITY, -INFINITY, -INFINITY};
static const box_t everywhere = {-INFINITY, -INFINITY, INFINITY, INFINITY};

static bool copy_everything(drawn_t* drawn);
static bool copy_changes(drawn_t* drawn, float distance);
static bool looks_the_same(const drawn_t* drawn, int vertex, float distance);
static bool is_invisible(const wb_colour_t* colours, int triangle);
static void add_triangle(box_t* box, const wb_vertex_t* corners);
static bool make_room(drawn_t* drawn, int count);

EMSCRIPTEN_KEEPALIVE drawn_t* bones_drawn_new(void)
{
  return calloc(1, sizeof(drawn_t));
}

EMSCRIPTEN_KEEPALIVE void bones_drawn_free(drawn_t* drawn)
{
  if (drawn == NULL) return;
  free(drawn->positions);
  free(drawn->uvs);
  free(drawn->colours);
  free(drawn);
}

// Copies what looks different in the last pose, or all of it if everything has to be drawn. Returns whether there is
// anything to draw, and bones_drawn_changed says where. Corners that moved less than the distance stay as they were
// drawn, so the copy is always what the canvas shows, and slow movement is not lost.
EMSCRIPTEN_KEEPALIVE bool bones_drawn_update(drawn_t* drawn, float distance, bool everything)
{
  if (everything || drawn->count != wb_mesh_vertex_count(mesh)) return copy_everything(drawn);
  return copy_changes(drawn, distance);
}

// Four numbers: left, bottom, right and top.
EMSCRIPTEN_KEEPALIVE const box_t* bones_drawn_changed(const drawn_t* drawn)
{
  return &drawn->changed;
}

EMSCRIPTEN_KEEPALIVE int bones_drawn_count(const drawn_t* drawn)
{
  return drawn->count;
}

EMSCRIPTEN_KEEPALIVE const wb_vertex_t* bones_drawn_positions(const drawn_t* drawn)
{
  return drawn->positions;
}

EMSCRIPTEN_KEEPALIVE const wb_uv_t* bones_drawn_uvs(const drawn_t* drawn)
{
  return drawn->uvs;
}

EMSCRIPTEN_KEEPALIVE const wb_colour_t* bones_drawn_colours(const drawn_t* drawn)
{
  return drawn->colours;
}

static bool copy_everything(drawn_t* drawn)
{
  const int count = wb_mesh_vertex_count(mesh);
  if (!make_room(drawn, count)) return false;
  memcpy(drawn->positions, wb_mesh_get_positions(mesh), count * sizeof(*drawn->positions));
  memcpy(drawn->uvs, wb_mesh_get_uvs(mesh), count * sizeof(*drawn->uvs));
  memcpy(drawn->colours, wb_mesh_get_colours(mesh), count * sizeof(*drawn->colours));
  drawn->count = count;
  drawn->changed = everywhere;
  return true;
}

static bool copy_changes(drawn_t* drawn, float distance)
{
  const wb_vertex_t* positions = wb_mesh_get_positions(mesh);
  const wb_uv_t* uvs = wb_mesh_get_uvs(mesh);
  const wb_colour_t* colours = wb_mesh_get_colours(mesh);
  bool has_changed = false;
  drawn->changed = nowhere;
  for (int i = 0; i + 2 < drawn->count; i += 3)
  {
    if (is_invisible(colours, i) && is_invisible(drawn->colours, i)) continue;
    bool same[3];
    for (int k = 0; k < 3; k++) same[k] = looks_the_same(drawn, i + k, distance);
    if (same[0] && same[1] && same[2]) continue;
    add_triangle(&drawn->changed, drawn->positions + i); // to clear it where it was
    for (int k = 0; k < 3; k++)
    {
      if (same[k]) continue;
      drawn->positions[i + k] = positions[i + k];
      drawn->uvs[i + k] = uvs[i + k];
      drawn->colours[i + k] = colours[i + k];
    }
    add_triangle(&drawn->changed, drawn->positions + i);
    has_changed = true;
  }
  return has_changed;
}

static bool looks_the_same(const drawn_t* drawn, int vertex, float distance)
{
  const wb_vertex_t p = wb_mesh_get_positions(mesh)[vertex], q = drawn->positions[vertex];
  if (fabsf(p.x - q.x) > distance || fabsf(p.y - q.y) > distance) return false; // z changes nothing here
  const wb_uv_t s = wb_mesh_get_uvs(mesh)[vertex], t = drawn->uvs[vertex];
  if (s.u != t.u || s.v != t.v) return false;
  const wb_colour_t a = wb_mesh_get_colours(mesh)[vertex], b = drawn->colours[vertex];
  if (fabsf(a.red - b.red) > same_colour || fabsf(a.green - b.green) > same_colour) return false;
  return fabsf(a.blue - b.blue) <= same_colour && fabsf(a.alpha - b.alpha) <= same_colour;
}

static bool is_invisible(const wb_colour_t* colours, int triangle)
{
  return colours[triangle].alpha == 0 && colours[triangle + 1].alpha == 0 && colours[triangle + 2].alpha == 0;
}

static void add_triangle(box_t* box, const wb_vertex_t* corners)
{
  for (int k = 0; k < 3; k++)
  {
    box->left = fminf(box->left, corners[k].x);
    box->right = fmaxf(box->right, corners[k].x);
    box->bottom = fminf(box->bottom, corners[k].y);
    box->top = fmaxf(box->top, corners[k].y);
  }
}

static bool make_room(drawn_t* drawn, int count)
{
  if (count <= drawn->capacity) return true;
  drawn->count = drawn->capacity = 0;
  free(drawn->positions);
  free(drawn->uvs);
  free(drawn->colours);
  drawn->positions = malloc(count * sizeof(*drawn->positions));
  drawn->uvs = malloc(count * sizeof(*drawn->uvs));
  drawn->colours = malloc(count * sizeof(*drawn->colours));
  if (!drawn->positions || !drawn->uvs || !drawn->colours) return false;
  drawn->capacity = count;
  return true;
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
