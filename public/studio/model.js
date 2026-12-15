(()=>{
const examples=[
 ['stone','Stone passage','Where can a stone travel?', 'A stone can travel from the kidney down the ureter, the tube that carries urine to the bladder. Some stones get stuck and block the flow of urine.', 'What happens if my stone doesn’t pass?', 'https://www.nhs.uk/conditions/kidney-stones/symptoms/', 'A pale stone travels down the ureter into the bladder.'],
 ['prostate','Benign prostate enlargement','Why is my stream weaker?', 'The prostate sits below the bladder. As it grows, it can squeeze the urethra, the tube you pass urine through. Watch the pale channel in the centre narrow.', 'Which options could help with my symptoms?', 'https://www.nhs.uk/conditions/enlarged-prostate/', 'The prostate enlarges around the urethra, narrowing the channel.'],
 ['laser','Laser ureteroscopy','How does the laser reach a stone?', 'A thin camera passes through the urethra and bladder into the ureter. A laser fibre inside the scope breaks the stone into smaller pieces. Your surgeon may remove fragments with a tiny basket.', 'Would I need a temporary stent afterwards?', 'https://www.ruh.nhs.uk/patients/patient_information/URO017_Ureteroscopic_stone_removal.pdf', 'A scope runs through the bladder into the ureter. A stone near the tip breaks into fragments.']
];
const view=$('#viewer'),play=$('#motion'),seek=$('#scrub'),hint=$('#hint'),buttons=$$('#scenes button');
let media,active=false,loaded=false,inView=false,auto=!reduce,model=false,frame,version=0;
let current=Math.max(0,examples.findIndex(a=>a[0]===new URLSearchParams(location.search).get('demo')));
function progress(){
 if(loaded&&media.duration){seek.value=1000*media.currentTime/media.duration;seek.setAttribute('aria-valuetext',Math.round(seek.value/10)+' percent')}
 if(active)frame=requestAnimationFrame(progress)
}
function run(enable){
 cancelAnimationFrame(frame);active=enable&&loaded;
 if(loaded){
  if(active){const node=media;const promise=node.play();promise?.catch(()=>{if(media===node)run(false)})}
  else media.pause()
 }
 play.textContent=active?'Pause':'Play';progress()
}
function move(to){
 if(!loaded)return;auto=false;run(false);media.currentTime=Math.min(to,.9999)*media.duration;progress()
}
seek.oninput=()=>move(+seek.value/1000);
play.onclick=()=>{auto=!active;run(auto)};
$('#restart').onclick=()=>{move(0);if(model){media.cameraOrbit='6deg 85deg auto';media.fieldOfView='auto';media.cameraTarget='auto';media.jumpCameraToGoal()}};
const io=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;if(inView&&!media)load(current);else run(inView&&auto)},{rootMargin:'100px'});
function ready(node){
 if(node!==media)return;
 loaded=true;play.disabled=seek.disabled=$('#restart').disabled=false;
 hint.textContent=(model?'Drag to rotate':'Video view')+' · Simplified illustration';
 run(inView&&auto)
}
function flat(i,token){
 if(token!==version)return;model=false;
 const node=media=document.createElement('video'),[key,,,,,,alt]=examples[i];
 node.loop=true;node.muted=true;node.playsInline=true;node.preload='auto';node.poster=key+'.jpg?v=6';
 node.setAttribute('aria-label',alt);node.onloadeddata=()=>ready(node);
 node.onerror=()=>{if(media===node){hint.textContent='Still illustration · Animation unavailable';$('.timeline').hidden=true}};
 node.src=key+'.mp4?v=6';view.replaceChildren(node);
}
let supports;
async function load(i){
 const token=++version,[key,,,,,,alt]=examples[i];
 run(false);loaded=false;media=null;play.disabled=seek.disabled=$('#restart').disabled=true;seek.value=0;
 $('.timeline').hidden=false;hint.textContent='Loading illustration…';
 const img=document.createElement('img');img.src=key+'.jpg?v=6';img.alt=alt;view.replaceChildren(img);
 try{
  if(supports===undefined){
   const ctx=document.createElement('canvas').getContext('webgl2');supports=!!ctx;ctx?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if(!supports)return flat(i,token);
  await import('./model-viewer.min.js');
  if(token!==version)return;
  const node=media=document.createElement('model-viewer');model=true;
  for(const [k,v] of Object.entries({'camera-controls':'','camera-orbit':'6deg 85deg auto',ar:'','ar-modes':'webxr scene-viewer quick-look','touch-action':'pan-y','interaction-prompt':'none',poster:key+'.jpg?v=6',loading:'eager',exposure:'1.17',alt})) node.setAttribute(k,v);
  const ar=document.createElement('button');ar.textContent='View in AR';ar.className='pill';ar.slot='ar-button';node.append(ar);
  node.addEventListener('load',()=>{if(media===node)ready(node)});
  node.addEventListener('error',()=>{if(media===node)flat(i,token)});
  node.addEventListener('ar-status',e=>{if(e.detail.status==='failed')hint.textContent='AR unavailable here · Use the on-screen model'});
  node.src=key+'.glb?v=6';view.replaceChildren(node);
  setTimeout(()=>{if(media===node&&!loaded)flat(i,token)},10000)
 }catch(err){flat(i,token)}
}
function select(i,update){
 current=i;const [key,topic,q,explain,ask,read,alt]=examples[i];
 buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
 $('#topic').textContent=topic;$('#question').textContent=q;$('#explain').textContent=explain;$('#ask').textContent='“'+ask+'”';
 $('#read').href=read;$('#read').textContent=i===2?'Read the NHS leaflet (PDF)':'Read the NHS guide';
 if(update){history.replaceState(null,'','?demo='+key+'#lab');auto=!reduce;load(i)}
 else{view.firstElementChild.src=key+'.jpg?v=6';view.firstElementChild.alt=alt}
}
buttons.forEach((btn,i)=>btn.onclick=()=>select(i,true));
$('#openLaser').onclick=e=>{if(e.ctrlKey||e.metaKey)return;e.preventDefault();select(2,true);$('#lab').scrollIntoView();buttons[2].focus({preventScroll:true})};
select(current,false);io.observe(view)
})();
