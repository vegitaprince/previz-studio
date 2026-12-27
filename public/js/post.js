// 화질 손상 필터. 해상도 저하 → 블러 → 실제 8×8 DCT 양자화(JPEG) → 색수차/계조/그레인
// 미리보기와 최종 렌더가 같은 셰이더를 거치므로 결과가 동일하다.
import * as THREE from 'three';

const VS = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';
const mk = (fs, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: 'precision highp float;precision highp int;out vec4 o;uniform sampler2D tex;\n' + fs, uniforms: { tex: { value: null }, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false });
const u = (v) => ({ value: v });

const encode = mk(`uniform vec2 res;uniform float k;
vec3 s(vec3 c){c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){vec2 uv=gl_FragCoord.xy/res;vec3 c=vec3(0);if(k<1.01){c=s(texture(tex,uv).rgb);}else{for(int y=0;y<4;y++)for(int x=0;x<4;x++)c+=s(texture(tex,uv+(vec2(x,y)-1.5)/4./res).rgb);c/=16.;}o=vec4(c,1);}`, { res: u(new THREE.Vector2()), k: u(1) });
const blur = mk(`uniform vec2 d;uniform vec2 res;void main(){vec2 uv=gl_FragCoord.xy/res;vec3 c=vec3(0);float w=0.;for(int i=-12;i<=12;i++){float g=exp(-float(i*i)/32.);c+=texture(tex,uv+d*float(i)).rgb*g;w+=g;}o=vec4(c/w,1);}`, { d: u(new THREE.Vector2()), res: u(new THREE.Vector2()) });
const cells = mk(`uniform vec2 n;void main(){vec2 c=floor(gl_FragCoord.xy);vec3 s=vec3(0);for(int y=0;y<6;y++)for(int x=0;x<6;x++)s+=texture(tex,(c+(vec2(x,y)+.5)/6.)/n).rgb;o=vec4(s/36.,1);}`, { n: u(new THREE.Vector2()) }); // 칸마다 평균색
const copy = mk('uniform vec2 res;void main(){o=vec4(texture(tex,gl_FragCoord.xy/res).rgb,1);}', { res: u(new THREE.Vector2()) });
const DCT = `uniform ivec2 size;const float PI=3.14159265;float cf(int k){return k==0?.70710678:1.;}float cs(int i,int k){return cos(float((2*i+1)*k)*PI/16.);}
vec3 yc(vec3 c){c*=255.;return vec3(.299*c.r+.587*c.g+.114*c.b-128.,-.168736*c.r-.331264*c.g+.5*c.b,.5*c.r-.418688*c.g-.081312*c.b);}
vec3 rg(vec3 y){y.x+=128.;return clamp(vec3(y.x+1.402*y.z,y.x-.344136*y.y-.714136*y.z,y.x+1.772*y.y)/255.,0.,1.);}
vec3 F(ivec2 p){return texelFetch(tex,min(p,size-1),0).rgb;}`;
const fx = mk(DCT + `void main(){ivec2 p=ivec2(gl_FragCoord.xy);int k=p.x&7,b=p.x-k;vec3 s=vec3(0);for(int i=0;i<8;i++)s+=yc(F(ivec2(b+i,p.y)))*cs(i,k);o=vec4(s*.5*cf(k),1);}`, { size: u(new THREE.Vector2()) });
const fy = mk(DCT + `uniform float q;
const int L[64]=int[64](16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99);
const int C[64]=int[64](17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99);
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int k=p.y&7,b=p.y-k,h=p.x&7;vec3 s=vec3(0);for(int i=0;i<8;i++)s+=F(ivec2(p.x,b+i))*cs(i,k);s*=.5*cf(k);
float S=q<50.?5000./q:200.-2.*q;vec3 Q=vec3(float(L[k*8+h]),vec2(float(C[k*8+h])));Q=clamp(floor((Q*S+50.)/100.),1.,255.);o=vec4(floor(s/Q+.5)*Q,1);}`, { size: u(new THREE.Vector2()), q: u(50) });
const iy = mk(DCT + `void main(){ivec2 p=ivec2(gl_FragCoord.xy);int i=p.y&7,b=p.y-i;vec3 s=vec3(0);for(int k=0;k<8;k++)s+=cf(k)*F(ivec2(p.x,b+k))*cs(i,k);o=vec4(s*.5,1);}`, { size: u(new THREE.Vector2()) });
const ix = mk(DCT + `void main(){ivec2 p=ivec2(gl_FragCoord.xy);int i=p.x&7,b=p.x-i;vec3 s=vec3(0);for(int k=0;k<8;k++)s+=cf(k)*F(ivec2(b+k,p.y))*cs(i,k);o=vec4(rg(s*.5),1);}`, { size: u(new THREE.Vector2()) });
const final = mk(`uniform vec2 org,res,px;uniform float chroma,poster,fade,desat,grain,seed;
float h(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){vec2 uv=(gl_FragCoord.xy-org)/res;vec2 d=(uv-.5)*chroma*.02;vec3 c=vec3(texture(tex,uv+d).r,texture(tex,uv).g,texture(tex,uv-d).b);
float g=dot(c,vec3(.299,.587,.114));c=mix(c,vec3(g),desat);c=mix(c,vec3(.5)+(c-.5)*.25,fade);
if(poster>0.){float n=mix(64.,4.,sqrt(poster));c=floor(c*n+.5)/n;}
if(grain>0.){vec2 q=floor(uv*px/1.5);float a=h(q+seed*17.13)+h(q*1.7+seed*3.7+9.)-1.;c+=a*grain*.45;}o=vec4(clamp(c,0.,1.),1);}`, { org: u(new THREE.Vector2()), res: u(new THREE.Vector2()), px: u(new THREE.Vector2()), chroma: u(0), poster: u(0), fade: u(0), desat: u(0), grain: u(0), seed: u(0) });

export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad); this.rts = {};
  }
  rt(name, w, h, type, samples = 0, filter = THREE.LinearFilter) {
    let r = this.rts[name];
    if (!r || r.width !== w || r.height !== h) { r?.dispose(); r = this.rts[name] = new THREE.WebGLRenderTarget(w, h, { type, samples, depthBuffer: name === 'scene', minFilter: filter, magFilter: filter, generateMipmaps: false }); }
    return r;
  }
  pass(m, src, dst) { m.uniforms.tex.value = src; this.quad.material = m; this.r.setRenderTarget(dst); this.r.render(this.sc, this.cam); }
  // rect: 화면에 그릴 때 {x,y,w,h}(물리 픽셀), 없으면 'out' 타깃에 그리고 반환
  render(scene, cam, W, H, f, frame, rect) {
    const r = this.r, HF = THREE.HalfFloatType, A = f.on ? f : { blur: 0, down: 0, jpeg: 0, grain: 0, chroma: 0, poster: 0, fade: 0, desat: 0, mosaic: 0, gap: 0 };
    r.setScissorTest(false);
    const S = this.rt('scene', W, H, HF, 4); r.setRenderTarget(S); r.render(scene, cam);
    const k = 1 + (A.down / 100) ** 1.5 * 11, w = Math.max(16, Math.round(W / k)), h = Math.max(16, Math.round(H / k));
    let cur = this.rt('a', w, h, HF);
    encode.uniforms.res.value.set(w, h); encode.uniforms.k.value = k; this.pass(encode, S.texture, cur);
    // gap: 모자이크 1장 뒤에 블러를 몇 장 둘지. 0이면 매 프레임 함께 건다. frame 은 컷 안에서의 프레임 번호
    const gap = Math.round(A.gap || 0), beat = !gap || ((frame % (gap + 1)) + gap + 1) % (gap + 1) === 0;
    if (A.mosaic > 0 && beat) {
      const px = (4 + A.mosaic * 0.6) / 1080 * Math.min(W, H), gw = Math.max(4, Math.round(W / px)), gh = Math.max(4, Math.round(H / px)), m = this.rt('m', gw, gh, HF, 0, THREE.NearestFilter), a2 = this.rt('a2', w, h, HF);
      cells.uniforms.n.value.set(gw, gh); this.pass(cells, cur.texture, m); copy.uniforms.res.value.set(w, h); this.pass(copy, m.texture, a2); cur = a2;
    }
    if (A.blur > 0 && !(gap && beat && A.mosaic > 0)) {
      const step = (A.blur / 100) ** 1.5 * 9 / 1080, b = this.rt('b', w, h, HF); blur.uniforms.res.value.set(w, h);
      blur.uniforms.d.value.set(step * H / W, 0); this.pass(blur, cur.texture, b); blur.uniforms.d.value.set(0, step); this.pass(blur, b.texture, cur);
    }
    if (A.jpeg > 0) {
      const pw = Math.ceil(w / 8) * 8, ph = Math.ceil(h / 8) * 8, F1 = this.rt('f1', pw, ph, THREE.FloatType, 0, THREE.NearestFilter), F2 = this.rt('f2', pw, ph, THREE.FloatType, 0, THREE.NearestFilter), J = this.rt('j', w, h, HF);
      fx.uniforms.size.value.set(w, h); for (const m of [fy, iy, ix]) m.uniforms.size.value.set(pw, ph);
      fy.uniforms.q.value = Math.max(1, 90 * (1 - A.jpeg / 100) ** 1.6);
      this.pass(fx, cur.texture, F1); this.pass(fy, F1.texture, F2); this.pass(iy, F2.texture, F1); this.pass(ix, F1.texture, J); cur = J;
    }
    const U = final.uniforms; for (const n of ['chroma', 'poster', 'fade', 'desat', 'grain']) U[n].value = A[n] / 100;
    U.seed.value = frame % 997; U.px.value.set(W, H);
    if (rect) {
      r.setRenderTarget(null); r.setViewport(rect.x, rect.y, rect.w, rect.h); r.setScissor(rect.x, rect.y, rect.w, rect.h); r.setScissorTest(true);
      const pr = r.getPixelRatio(); U.org.value.set(rect.x * pr, rect.y * pr); U.res.value.set(rect.w * pr, rect.h * pr);
      final.uniforms.tex.value = cur.texture; this.quad.material = final; r.render(this.sc, this.cam); return null;
    }
    const out = this.rt('out', W, H, THREE.UnsignedByteType); U.org.value.set(0, 0); U.res.value.set(W, H); this.pass(final, cur.texture, out); r.setRenderTarget(null); return out;
  }
}
