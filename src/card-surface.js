import * as T from 'three'
import { cardStencil } from './bloom.js'

// Keep the original unlit texels and add a narrow reflection to the sleeve.
// The direction is shared by the whole card, so compute it per vertex.
export function cardSurface(map, keyPosition) {
  const material = new T.MeshBasicMaterial({ map, ...cardStencil, toneMapped: false })
  const sheen = { value: 0 }
  material.userData.sheen = sheen
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sheen = sheen
    shader.uniforms.keyPosition = { value: keyPosition }
    shader.vertexShader =
      'uniform vec3 keyPosition; varying vec3 reflection;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 view=normalize(cameraPosition-modelMatrix[3].xyz);
      vec3 halfway=normalize(view+normalize(keyPosition));
      reflection=vec3(dot(normalize(modelMatrix[0].xyz),halfway),
                      dot(normalize(modelMatrix[1].xyz),halfway),
                      1.0-abs(dot(normalize(modelMatrix[2].xyz),view)));
    `,
      )
    shader.fragmentShader =
      'uniform float sheen; varying vec3 reflection;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      if(sheen>0.0){
        vec2 uv=vMapUv;
        vec2 edge=min(uv,1.0-uv)*vec2(1.0,1.4);
        float lip=1.0-smoothstep(0.012,0.044,min(edge.x,edge.y));
        float band=uv.x+0.51*uv.y-0.81+dot(reflection.xy,vec2(0.74,0.48));
        float glint=1.0-smoothstep(0.0,0.16,abs(band));
        float grazing=0.56+0.44*smoothstep(0.0,0.56,reflection.z);
        vec3 foil=0.56+0.44*cos(17.0*band+uv.y*5.0+vec3(0.0,2.1,4.2));
        // Keep the title, rules and stats out of the sweep.
        float art=smoothstep(0.38,0.56,uv.y)*(1.0-smoothstep(0.86,0.92,uv.y));
        outgoingLight+=sheen*grazing*foil*(lip*(0.084+0.32*glint)+art*glint*0.09);
      }
      #include <opaque_fragment>`,
      )
  }
  return material
}
