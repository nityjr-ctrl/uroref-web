(async()=>{
const c=$('#model'),spin=$('#spin'),reset=$('#reset'),hint=$('#hint');
try{
 const gl=c.getContext('webgl',{antialias:true,alpha:false});
 const file=await (await fetch('renal.glb')).arrayBuffer(),jsLen=new DataView(file).getUint32(12,true);
 const scene=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,jsLen)));
 function array(i){let a=scene.accessors[i],v=scene.bufferViews[a.bufferView],type=a.type==='VEC3'?Float32Array:Uint16Array;return new type(file,28+jsLen+v.byteOffset,v.byteLength/type.BYTES_PER_ELEMENT)}
 const parts=scene.meshes[0].primitives.map(p=>({p:array(p.attributes.POSITION),n:array(p.attributes.NORMAL),t:array(p.indices)}));
 let y=.44,x=0,layer=0,move=!reduce,visible=false,drag=null,last=0,draw;
 if(gl){
 const program=gl.createProgram();
 function shader(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s)}
 shader(gl.VERTEX_SHADER,`attribute vec3 p,n;uniform float x,y;varying vec3 N;
 vec3 rot(vec3 v){float a=cos(y)*v.x+sin(y)*v.z,b=cos(y)*v.z-sin(y)*v.x;return vec3(a,cos(x)*v.y-sin(x)*b,sin(x)*v.y+cos(x)*b);}
 void main(){gl_Position=vec4(rot(p)*vec3(.79,.79,-.6),1.);N=rot(n);}`);
 shader(gl.FRAGMENT_SHADER,`precision mediump float;varying vec3 N;uniform float tone;
 void main(){vec3 n=normalize(N);float a=max(0.,dot(n,normalize(vec3(-.52,.74,.425))));float b=max(0.,dot(n,normalize(vec3(.89,.31,.32))));
 float g=max(0.,dot(n,normalize(vec3(-.31,.49,.813))));float m=tone*(.18+.57*a+.25*b+.05*n.z+.11*n.y)+.46*pow(g,37.)+.25*pow(b,18.)+.47*pow(max(0.,1.-abs(n.z)),3.)+.25*pow(max(0.,dot(n,vec3(0.,-.89,.45))),12.);gl_FragColor=vec4(vec3(m),1.);}`);
 gl.linkProgram(program);gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.clearColor(9/255,9/255,9/255,1);
 const loc=['p','n'].map(a=>gl.getAttribLocation(program,a)),un=['x','y','tone'].map(a=>gl.getUniformLocation(program,a));
 const buffer=(a,target)=>{let b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,a,gl.STATIC_DRAW);return b};
 parts.forEach(o=>{o.args=[o.p,o.n].map(a=>buffer(a,gl.ARRAY_BUFFER));o.tris=buffer(o.t,gl.ELEMENT_ARRAY_BUFFER);o.lines=buffer(new Uint16Array(o.t.filter((v,i)=>i%3!==2)),gl.ELEMENT_ARRAY_BUFFER)});
 draw=()=>{gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(un[0],x);gl.uniform1f(un[1],y);parts.forEach((o,k)=>{if(layer===1&&!k)return;gl.uniform1f(un[2],k===1?.68:1);o.args.forEach((b,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(loc[i]);gl.vertexAttribPointer(loc[i],3,gl.FLOAT,false,0,0)});const wire=layer===2&&k===0;gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,wire?o.lines:o.tris);gl.drawElements(wire?gl.LINES:gl.TRIANGLES,wire?o.t.length*2/3:o.t.length,gl.UNSIGNED_SHORT,0)})};
 }else{
 const ctx=c.getContext('2d');
 draw=()=>{ctx.fillStyle='#090909';ctx.fillRect(0,0,c.width,c.height);let a=Math.cos(y),b=Math.sin(y),r=Math.cos(x),s=Math.sin(x);
 parts.forEach((o,k)=>{if(!k&&layer===1)return;const v=o.p;ctx.fillStyle=k?'#ddd':'#aaa';for(let i=0;i<v.length;i+=3){let u=a*v[i]+b*v[i+2],z=a*v[i+2]-b*v[i],h=r*v[i+1]-s*z;ctx.globalAlpha=Math.min(1,Math.max(.15,.62+z*.6));ctx.fillRect(470+371*u,470-371*h,layer===2?2:4,layer===2?2:4)}});ctx.globalAlpha=1};
 }
 function animate(t){if(!move||!visible)return;if(t-last>30){y+=Math.min(.05,(t-last)/1000)*.32;last=t;draw()}requestAnimationFrame(animate)}
 function play(b){let start=b&&!move;move=b;spin.textContent=move?'Pause rotation':'Auto rotate';if(start)requestAnimationFrame(animate)}
 new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)requestAnimationFrame(animate)}).observe(c);
 c.onpointerdown=e=>{drag=[e.clientX,e.clientY];c.setPointerCapture(e.pointerId);play(false)};
 c.onpointermove=e=>{if(!drag)return;y+=(e.clientX-drag[0])*.014;x=Math.max(-1.2,Math.min(1.2,x+(e.clientY-drag[1])*.009));drag=[e.clientX,e.clientY];draw()};c.onpointercancel=c.onpointerup=()=>drag=null;
 c.onkeydown=e=>{if(!e.key.startsWith('Arrow'))return;e.preventDefault();play(false);y+=e.key==='ArrowLeft'?-.22:e.key==='ArrowRight'?.22:0;x+=e.key==='ArrowUp'?-.18:e.key==='ArrowDown'?.18:0;draw()};
 group('#layers',i=>{layer=i;draw()});spin.onclick=()=>play(!move);reset.onclick=()=>{x=0;y=.44;play(false);draw()};play(move);draw()
}catch(err){spin.hidden=reset.hidden=true;hint.textContent='Still views';group('#layers',i=>c.style.backgroundImage='url('+['renal.jpg','inner.jpg','mesh.jpg'][i]+')')}
})();
