import Konva from 'konva';
import VueKonva from 'vue-konva';

/**
 * The floor-plan canvas (root docs/28 §8, docs/29 §6). Registered with a
 * `Konva` prefix — `<konva-stage>`, `<konva-rect>` — because the library's
 * default `v-` prefix collides with Vuetify's components (as in the panel,
 * starter_kit_nuxt_admin/plugins/konva.client.ts).
 *
 * `hitOnDragEnabled` keeps hit detection running while the stage is being
 * dragged, which a two-finger pinch on a phone needs.
 */
export default defineNuxtPlugin((nuxtApp) => {
  Konva.hitOnDragEnabled = true;
  nuxtApp.vueApp.use(VueKonva, { prefix: 'Konva' });
});
