const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const dialog=$('#film'),video=$('#film video');
$('.watch').onclick=()=>{$('.sample video').pause();dialog.showModal();video.play().catch(()=>{})};
$('#close').onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog)dialog.close()};dialog.onclose=()=>video.pause();
$('#menu').onclick=()=>$('#menu').setAttribute('aria-expanded',$('nav').classList.toggle('show'));
$('nav').onclick=()=>{$('nav').classList.remove('show');$('#menu').setAttribute('aria-expanded','false')};
function group(selector,callback){let btns=$$(selector+' button');btns.forEach((b,i)=>b.onclick=()=>{btns.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));callback(i)})}
const trial=$('#trial'),lesson=$('#lesson');
const hospitals=[['Spire Regency','Macclesfield','https://www.spirehealthcare.com/spire-regency-hospital-macclesfield/consultants/mr-omar-w-shareef-al-mula-abed-c7052762/'],['Circle Health Group','Consultant profile','https://www.circlehealthgroup.co.uk/consultants/omar-al-mula-abed']];
let clinic=0,mode=1,funding=0;
function show(step=0,focus=true){
 trial.replaceChildren();
 const add=(el,x,cb)=>{const node=document.createElement(el);node.textContent=x;trial.append(node);if(cb)node.onclick=cb;return node};
 const title=t=>add('h3',t),btn=(name,fn)=>add('button',name,fn),para=t=>add('p',t),back=(i,label='Go back')=>btn(label,()=>show(i)).className='back';
 const link=(s,url)=>{let a=add('a',s);a.href=url;a.target='_blank';a.rel='noopener'};
 if(!mode){
  title('Private urology care');para('Consultations and treatment at several hospitals. Get in touch for more information.');
  if(!step)btn('Contact us',()=>show(1));else{para('Call the office to ask about locations, insurance and availability.');back(0)}
  lesson.textContent='The patient still has to ask which hospital to contact.';
 }else{
  const [h,loc,url]=hospitals[clinic];
  if(step===0){title('Where would you like to be seen?');para('Choose a route for a private urology consultation.');
   hospitals.forEach(([name,city],i)=>btn(name+' · '+city,()=>{clinic=i;show(1)}));btn('I’d like to speak to the secretary',()=>show(3));
   lesson.textContent='Each choice leads to the relevant provider or secretary.'}
  if(step===1){title(h);para('How will you pay?');['I have insurance','I’m paying for myself'].forEach((x,i)=>btn(x,()=>{funding=i;show(2)}));back(0,'Change provider');lesson.textContent='The next step changes with the patient’s answer.'}
  if(step===2){title(funding?'Ask about fees':'Check your cover');para(funding?'Ask the hospital for the consultation fee and any separate charges.':'Check with your insurer that your policy covers this consultant and hospital. Use the example links below, then return here to book.');if(!funding){const a=add('a','Check insurer links');a.href='#insurers'}link(h+' · Consultant profile',url);back(1);back(0,'Start again');lesson.textContent='These links open the real provider sites. The demo never books an appointment.'}
  if(step===3){title('Speak to the practice');para('Find the secretary’s details on the practice website.');link('Visit the practice website','https://omarshareefurology.co.uk/');back(0);lesson.textContent='A telephone route stays available alongside online booking.'}
 }
 if(focus){const h3=trial.querySelector('h3');h3.tabIndex=-1;h3.focus({preventScroll:true})}
}
group('#compare',i=>{mode=i;show(0,false)});show(0,false);
const reel=$('#portfolio'),slides=[...reel.children];
slides.forEach((a,i)=>{let pic=new Image();pic.src=['scene-uroref-desk.jpg','mesh.jpg','scan.png','inner.jpg','hero-corridor.jpg','iris.jpg'][i];pic.alt='';pic.loading='lazy';a.prepend(pic);let txt=document.createElement('b');txt.textContent='Visit project';a.append(txt);a.classList.add('single-project-item');const box=document.createElement('div');box.className='grid-caption';box.append(...Array.from(a.children).slice(1));a.append(box)});
const chevron='<svg aria-hidden="true" width="51" height="12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M50.53 6.53a.75.75 0 000-1.06L45.757.697a.75.75 0 00-1.06 1.06L48.939 6l-4.242 4.243a.75.75 0 001.06 1.06L50.53 6.53zM0 6.75h50v-1.5H0v1.5z" fill="#12394b"/></svg>';
reel.insertAdjacentHTML('afterend','<div class="reel"><hr><output aria-live="polite"></output><button aria-label="Previous project">'+chevron+'</button><button aria-label="Next project">'+chevron+'</button></div>');
let current=0;
function gotoSlide(i){i=(i+slides.length)%slides.length;reel.scrollTo({left:slides[i].offsetLeft-slides[0].offsetLeft,behavior:reduce?'instant':'smooth'})}
function position(){if(reel.classList.contains('grid'))return;current=Math.min(slides.length-1,Math.round(reel.scrollLeft/(slides[1].offsetLeft-slides[0].offsetLeft)));$('.reel output').value='0'+(current+1)+' / 06';$('.reel hr').style.background='linear-gradient(to right,#111 '+(current+1)*100/6+'%,#ddd 0)'}
$$('.reel button').forEach((b,i)=>b.onclick=()=>gotoSlide(current+(i?1:-1)));reel.onscroll=position;reel.onkeydown=e=>{if(reel.classList.contains("grid"))return;if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();gotoSlide(current+(e.key==='ArrowRight'?1:-1))}};position();
function layout(i){reel.classList.toggle('grid',i===0);reel.tabIndex=i?0:-1;reel.setAttribute('aria-label',i?'Selected work carousel':'Selected project gallery');if(i){reel.scrollLeft=0;position()}}
group('#views',layout);layout(0);
group('#planview',i=>$('#plans').className=['website','support','all'][i]);
const plans=[['Bronze','990','One long page',1,1,''],['Silver','1,890','Up to 6 pages',2,2,''],['Gold','2,990','Up to 12 pages',2,4,'Maintenance course*'],['Platinum','4,990','Up to 20 pages',3,6,'Maintenance course*']];
const sitesByTier={Bronze:'One page with your biography, specialties, clinic details and a secretary contact link.',Silver:'Separate pages for your profile, conditions, procedures, locations, fees and contact details.',Gold:'Room for a treatment library, patient FAQs and individual clinic pages.',Platinum:'A symptom finder, hospital booking routes, insurer links, reviews and bot controls.'};
const offers=[['Annual care plan','£290 a year'],['QR clinic cards','£150'],['Easy read mode','£290'],['PubMed updates','£190'],['Second language','From £390'],['Google profile and structured data','£190'],['Matching stationery','£190'],['Aftercare timelines','£150 each']];
for(let [k,v] of offers)$('#extras').insertAdjacentHTML('beforeend','<div><span>'+k+'</span><b>'+v+'</b></div>');
const sel=$('#package');for(let [tier,price,pages,r,s,extra] of plans){
 sel.add(new Option(tier+' · £'+price,tier));$('#plans').insertAdjacentHTML('beforeend','<article class="plan"><h3>'+tier+'</h3><b>£'+price+'</b><div class="size">'+pages+'</div><div class="use">'+sitesByTier[tier]+'</div><p class="supportinfo">'+r+' revision round'+(r>1?'s':'')+'<br>'+s+' support session'+(s>1?'s':'')+'<br>'+extra+'</p><a class="plain" data-tier="'+tier+'" href="#brief">Choose '+tier+'</a></article>')}
$('#plans').insertAdjacentHTML('afterend','<p style="font-size:14px;margin:15px 0 25px">* Three hours of recorded training are planned. We confirm availability before agreement.</p>');
sel.add(new Option('Founding Platinum · £3,490','Founding Platinum'));$$('[data-tier]').forEach(a=>a.onclick=()=>{sel.value=a.dataset.tier;refreshSummary()});
const form=$('#builder');form.elements.Name.oninput=e=>$('#preview').textContent=e.target.value||'Consultant profile';
for(let [name,tone,bg] of [['Graphite','#151515','#e9e9e9'],['Teal','#005555','#ddf1ef'],['Navy','#182947','#e7eefb'],['Plum','#572343','#f5e9f2'],['Forest','#284821','#e9f1e6']]){
 const l=document.createElement('label');l.innerHTML='<input type="radio" name="Palette" value="'+name+'" '+(name==='Graphite'?'checked':'')+'>'+name;$('#colours').append(l);l.onchange=()=>{$('.palette').style.background=bg;$('.palette').style.setProperty('--tone',tone)}}
for(let item of ['Hospital links','Insurer logos','3D diagnosis','3D procedure','AR','VR','Narration','Clinician film','AI avatar','Pictures']){const l=document.createElement('label');l.className='asset';l.innerHTML=item+'<select name="'+item+'"><option>Undecided</option><option>Not needed</option><option>Commission</option><option>Licensed stock</option><option>I can provide</option></select>';$('#assets').append(l)}
function refreshSummary(){
 const data=new FormData(form),tier=sel.value,plan=plans.find(row=>row[0]===(tier==='Founding Platinum'?'Platinum':tier));
 const entries=[['Package',sel.selectedOptions[0].textContent],['Palette',data.get('Palette')]];
 if(plan){entries.splice(1,0,['Pages',plan[2]],['Support',plan[4]+' session'+(plan[4]===1?'':'s')]);}
 const more=Array.from($('#assets').querySelectorAll('select')).filter(x=>x.value!=='Undecided'&&x.value!=='Not needed').map(x=>x.name);
 if(more.length)entries.push(['To discuss',more.join(', ')]);
 const summary=$('#scopeSummary');summary.replaceChildren();
 for(const [name,value] of entries){const row=document.createElement('div');row.className='side-cart__item';const label=document.createElement('span'),amount=document.createElement('b');label.textContent=name;amount.textContent=value;row.append(label,amount);summary.append(row)}
}
form.addEventListener('change',refreshSummary);refreshSummary();
const briefText=()=>Array.from(new FormData(form)).filter(([k,v])=>v.trim()&&v!='Undecided').map(([k,v])=>k+'  /  '+(k==='Package'?sel.selectedOptions[0].textContent:v)).join('\n\n');
form.onsubmit=e=>{e.preventDefault();let url='mailto:nity@uroref.com?subject=UroRef%20Studio%20website%20brief&body='+encodeURIComponent(briefText());$('#notice').textContent=url.length>1900?'For a longer brief, use Save brief and attach the file to an email to nity@uroref.com.':'Send from your email app. If it didn’t open, save the brief and email it to nity@uroref.com.';if(url.length<=1900)location.href=url};
$('#save').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([briefText()],{type:'text/plain;charset=utf-8'}));a.download='Studio-brief.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
function linkedFilm(){if(location.hash==='#film'&&!dialog.open){$('.sample video').pause();dialog.showModal();video.play().catch(()=>{});}}
window.addEventListener('hashchange',linkedFilm);linkedFilm();

(()=>{
 const belt=$('.belt'),track=$('.track'),hold=$('#hold');
 const copy=$('.logos').cloneNode(true);copy.setAttribute('aria-hidden','true');
 copy.querySelectorAll('a').forEach(a=>a.tabIndex=-1);track.append(copy);
 function pause(v){belt.classList.toggle('still',v);hold.textContent=v?'Animate logos':'Pause logos'}
 pause(reduce);hold.onclick=()=>pause(!belt.classList.contains('still'));
 belt.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))pause(true)});
})();
(()=>{
const features=[
 ['Bespoke websites for consultants','Built by a clinician.','For clinicians.','A hand-coded website that shows patients what you treat, where you practise and how to book.','iris','What you get','#included'],
 ['Hospital and insurer links','Make the next','step clear.','Let patients choose a clinic, check their cover and find the right booking page.','hands','Try booking','#experience'],
 ['Patient education','Explain it once.','Replay it at home.','Let patients revisit your explanation through a short film or an interactive 3D model.','doctor','Patient tools','#welcome']
];
let i=0;
function showFeature(change){
 i=(i+change+features.length)%features.length;
 const [tag,line1,line2,lead,name,label,href]=features[i];
 $('#category').textContent=tag;$('h1').replaceChildren(line1,document.createElement('br'),line2);
 $('#lead').textContent=lead;$('#explore').textContent=label;$('#explore').href=href;
 const src='studio-'+name+'.jpg';$('.hero-img').src=src;$('.hero-area').style.setProperty('--photo','url('+src+')')
}
$('#previous').onclick=()=>showFeature(-1);$('#next').onclick=()=>showFeature(1);
})();
