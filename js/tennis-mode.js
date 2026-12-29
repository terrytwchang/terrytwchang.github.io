/* Tennis Mode lifecycle and site integration. */
(() => {
  'use strict';
  const root=document.documentElement, button=document.querySelector('.tennis-trigger');
  const classicButton=document.querySelector('.classic-trigger');
  const back=document.querySelector('.tennis-back');
  const score=document.querySelector('.tennis-score'),status=document.querySelector('#tennis-status');
  const title=document.querySelector('#hero-title'),footer=document.querySelector('.status-bar');
  const aboutGroup=document.querySelector('.hero__about');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const animals=['rabbit','panda'].map(name=>[...classicButton.querySelectorAll(`.classic-trigger__animal--${name}`)]);
  const DURATION=1.5;
  const state={active:false,settled:false,entering:false,startedAt:null,loading:null,scene:null,raf:0,last:0,dirty:false};
  let marker=null,ballMotion=null,ballAngle=0,resizeTimer=0,scenePromise=null,prepared=false;
  let animalTimer=0,nextAnimal=0;
  function stopAnimalPeeks(){
    clearTimeout(animalTimer);animalTimer=0;
    animals.flat().forEach(el=>el.classList.remove('is-peeking'));
  }
  function queueAnimalPeek(delay){
    animalTimer=window.setTimeout(()=>{
      if(!state.active||reduce.matches||document.hidden)return;
      animals[nextAnimal].forEach(el=>el.classList.add('is-peeking'));
      nextAnimal=1-nextAnimal;
    },delay);
  }
  function startAnimalPeeks(){
    stopAnimalPeeks();
    if(!state.active||reduce.matches||document.hidden)return;
    nextAnimal=Math.random()<.5?0:1;
    queueAnimalPeek(700+Math.random()*900);
  }
  classicButton.addEventListener('animationend',event=>{
    if(event.animationName!=='classic-peek'||event.target.classList.contains('classic-trigger__grip'))return;
    if(!state.active||!event.target.classList.contains('is-peeking'))return;
    animals.flat().forEach(el=>el.classList.remove('is-peeking'));
    queueAnimalPeek(2400+Math.random()*3600);
  });
  function loadScript(src){return new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(new Error('Could not load '+src))};document.head.append(s)
  })}
  function load(){
    if(state.scene)return Promise.resolve(state.scene);
    if(!scenePromise){
      scenePromise=(async()=>{
        if(!window.THREE)await loadScript('js/vendor/three.min.js');
        if(!window.TennisScene)await loadScript('js/tennis3d.js');
        state.scene=window.TennisScene.create({backCanvas:back});
        return state.scene;
      })().finally(()=>{scenePromise=null});
    }
    return scenePromise;
  }
  function date(){
    const d=new Date(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');
    score.querySelector('.tennis-score__month').textContent=m;
    score.querySelector('.tennis-score__day').textContent=day;
    return m+'/'+day
  }
  function layout(){
    if(!state.scene)return;
    const w=innerWidth,h=innerHeight;
    const top=document.querySelector('.side-nav').getBoundingClientRect().bottom;
    const bottom=footer.getBoundingClientRect().height,mobile=w/h<.9;
    // Navigation now occupies the top edge. Fit the court in the space
    // between it and the footer, centered across the viewport.
    const cx=w/2,cy=(top+h-bottom)/2,reach=window.TennisScene.layoutReach;
    const long=23.77+2*reach,short=10.97+2*reach;
    const outerW=mobile?short:long,outerH=mobile?long:short;
    const blueW=mobile?10.97:23.77,blueH=mobile?23.77:10.97;
    const scale=Math.max(.1,Math.min(
      (cx-8)/(outerW/2),(w-8-cx)/(outerW/2),
      (cy-top-12)/(outerH/2),(h-bottom-16-cy)/(outerH/2)
    ));
    root.style.setProperty('--tennis-court-x',`${cx}px`);
    const titleScale=Math.max(.75,Math.min(1.65,blueW*scale*.82/Math.max(1,title.offsetWidth)));
    root.style.setProperty('--tennis-title-scale',String(titleScale));
    const heroTop=title.closest('.hero').getBoundingClientRect().top+scrollY;
    const titleTop=cy-blueH*scale*.70;
    state.scene.layout({width:w,height:h,mobile,cx,cy,scale,bottom});
    root.style.setProperty('--tennis-title-y',`${Math.round(titleTop-heroTop-title.offsetTop+title.offsetHeight*(titleScale-1)/2)}px`);
    root.style.setProperty('--tennis-title-x',`${Math.round(cx-(title.offsetLeft+title.offsetWidth/2))}px`);
    // Project the bottom of the green surround into screen coordinates.
    const projection=Math.hypot(90,14);
    const courtBottom=cy+((blueH*.5+window.TennisScene.surroundReach)*90+.57*14)*scale/projection;
    const aboutTop=Math.min(
      (courtBottom+h-bottom)/2-aboutGroup.offsetHeight/2-Math.max(110,h*.20),
      h-bottom-aboutGroup.offsetHeight-32
    );
    // The group remains in the hero layout, even while its button is translated.
    if(aboutGroup.offsetWidth){
      root.style.setProperty('--tennis-about-dx',`${cx-(aboutGroup.offsetLeft+aboutGroup.offsetWidth/2)}px`);
      root.style.setProperty('--tennis-about-dy',`${aboutTop-heroTop-aboutGroup.offsetTop}px`);
    }
    state.dirty=true;positionMarker(false)
  }
  function ballAnchor(bar){
    const r=bar.getBoundingClientRect();
    return {x:r.left+r.width*.32,y:r.top-8};
  }
  function stopBallMotion(){
    if(ballMotion)cancelAnimationFrame(ballMotion.frame);
    ballMotion=null;
    if(marker){
      marker.classList.remove('is-moving');marker.style.removeProperty('transform');
      marker.querySelector('.tennis-nav-ball__seams').style.transform=`rotate(${ballAngle}deg)`;
    }
  }
  function positionMarker(animate){
    if(!marker)return;
    const bar=document.querySelector('.side-nav__link.is-active .side-nav__bar');
    if(!bar||marker.parentElement===bar)return;
    const now=performance.now(),oldBar=marker.parentElement;
    const old=oldBar?ballAnchor(oldBar):null;
    // Sample the trajectory itself so an interruption keeps its velocity.
    const current=ballMotion?ballMotion.plan.sample((now-ballMotion.start)/1000):null;
    if(current)ballAngle=current.angle;
    stopBallMotion();
    bar.append(marker);
    if(!animate||reduce.matches||!old)return;
    const target=ballAnchor(bar);
    const plan=window.TennisBallMotion.create({
      x:old.x+(current?.x||0)-target.x,y:old.y+(current?.y||0)-target.y,
      vx:current?.vx,vy:current?.vy,angle:ballAngle,omega:current?.omega,
      duration:window.TennisScene.navigationSeconds
    });
    const seams=marker.querySelector('.tennis-nav-ball__seams');
    const motion={plan,start:now,frame:0};ballMotion=motion;marker.classList.add('is-moving');
    function draw(time){
      if(ballMotion!==motion)return;
      const s=plan.sample((time-now)/1000);ballAngle=s.angle;
      marker.style.transform=`translate3d(${s.x}px,${s.y}px,0) scale(${s.sx},${s.sy})`;
      seams.style.transform=`rotate(${s.angle}deg)`;
      if(s.done)stopBallMotion();
      else motion.frame=requestAnimationFrame(draw);
    }
    draw(now);
  }
  function wake(){if(!state.raf&&!document.hidden){state.last=0;state.raf=requestAnimationFrame(tick)}}
  const clamp=n=>Math.max(0,Math.min(1,n));
  function easeBetween(a,b,t){
    const x=clamp((t-a)/(b-a));return x*x*(3-2*x)
  }
  const timelineProperties=[
    '--tennis-sun-opacity','--tennis-old-scene-opacity','--tennis-scene-opacity',
    '--tennis-title-progress','--tennis-title-color','--tennis-trigger-opacity','--tennis-nav-progress','--tennis-accent-color'
  ];
  function clearTimeline(){
    timelineProperties.forEach(name=>root.style.removeProperty(name));
    root.classList.remove('is-tennis-entering');
  }
  function timeline(t){
    // Every layer uses the same elapsed time, including the spring.
    const sun=easeBetween(0,.5,t),old=easeBetween(.1,.8,t);
    const p=clamp((t-.12)/1.28);
    const titleProgress=p*p*p*(p*(p*6-15)+10);
    root.style.setProperty('--tennis-sun-opacity',String(1-sun));
    root.style.setProperty('--tennis-old-scene-opacity',String(1-old));
    root.style.setProperty('--tennis-scene-opacity',String(easeBetween(0,.4,t)));
    root.style.setProperty('--tennis-title-progress',String(titleProgress));
    const c=[31,36,48].map((v,i)=>Math.round(v+([16,21,26][i]-v)*titleProgress));
    root.style.setProperty('--tennis-title-color',`rgb(${c.join(',')})`);
    const accent=[200,69,58].map((v,i)=>Math.round(v+([36,103,173][i]-v)*easeBetween(0,.8,t)));
    root.style.setProperty('--tennis-accent-color',`rgb(${accent.join(',')})`);
    root.style.setProperty('--tennis-trigger-opacity',String(1-easeBetween(0,.25,t)));
    root.style.setProperty('--tennis-nav-progress',String(easeBetween(.3,.8,t)));
    state.scene.setFlight(t/DURATION);
    if(t>=.3){
      const elapsed=t-.3,omega=Math.sqrt(150-6.5*6.5);
      const decay=Math.exp(-6.5*elapsed);
      const y=-innerHeight*.6*decay*
        (Math.cos(omega*elapsed)+6.5/omega*Math.sin(omega*elapsed));
      score.style.setProperty('--score-y',y+'px');
      score.style.setProperty('--score-angle',Math.sin(omega*elapsed)*decay*3+'deg');
    } else {
      score.style.setProperty('--score-y',-innerHeight*.6+'px');
      score.style.setProperty('--score-angle','0deg');
    }
    state.dirty=true;
  }
  function tick(now){
    state.raf=0;if(!state.active)return;
    const dt=state.last?Math.min(.05,(now-state.last)/1000):0;state.last=now;
    if(state.entering){
      if(state.startedAt===null)state.startedAt=now;
      const t=Math.min(DURATION,(now-state.startedAt)/1000);
      timeline(t);
      if(t>=DURATION){
        state.entering=false;state.settled=true;
        root.classList.add('is-tennis-court');
        score.style.setProperty('--score-y','0px');
        score.style.setProperty('--score-angle','0deg');
        clearTimeline();
      }
    }
    const moving=state.scene.update(dt);
    try {
      if(moving||state.dirty)state.scene.render();
    } catch (error) {
      console.warn('Tennis court could not render',error);
      exit();status.textContent='Tennis Mode could not start. Please try again.';return;
    }
    state.dirty=false;
    if(moving||state.entering)state.raf=requestAnimationFrame(tick);
  }
  function finalNow(){
    state.entering=false;state.startedAt=null;state.settled=true;
    state.scene.showFinal();
    state.scene.goTo(root.dataset.page,true);
    setSceneSection(root.dataset.page);
    root.classList.add('is-tennis-sun-out','is-tennis-scene-out','is-tennis-title','is-tennis-court','is-tennis-score');
    score.style.setProperty('--score-y','0px');score.style.setProperty('--score-angle','0deg');
    clearTimeline();state.dirty=true;wake()
  }
  async function activate(){
    if(state.active||state.loading)return;
    button.classList.add('is-loading');button.setAttribute('aria-disabled','true');
    root.classList.add('is-tennis-loading');
    const token={};state.loading=token;
    try{
      await load();if(state.loading!==token)return;
      state.active=true;state.settled=false;state.startedAt=null;updateHomeCourtFade();
      layout();date();
      const animate=!reduce.matches&&root.dataset.page==='home';
      if(animate){
        setSceneSection('home');
        state.scene.fly();
        state.entering=true;timeline(0);
        root.classList.add('is-tennis-entering');
      } else {
        state.scene.showFinal();state.scene.goTo(root.dataset.page,true);
        setSceneSection(root.dataset.page);
      }
      root.classList.add('is-tennis-mode','is-tennis-sun-out','is-tennis-scene-out');
      startAnimalPeeks();
      root.classList.remove('is-tennis-loading');
      status.textContent='Tennis court. The scoreboard shows '+date()+'. Press Escape to exit.';
      if(!marker){
        marker=document.createElement('span');marker.className='tennis-nav-ball';marker.setAttribute('aria-hidden','true');
        const surface=document.createElement('span');surface.className='tennis-nav-ball__surface';
        const seams=document.createElement('span');seams.className='tennis-nav-ball__seams';surface.append(seams);marker.append(surface);
      }
      positionMarker(false);
      if(animate)root.classList.add('is-tennis-title','is-tennis-score');
      else finalNow();
      state.loading=null;button.classList.remove('is-loading');button.removeAttribute('aria-disabled');wake();
    }catch(error){
      if(state.loading!==token)return;
      exit();
      status.textContent='Tennis Mode could not start. Please try again.';console.warn('Tennis Mode unavailable',error);
      if(state.scene){state.scene.dispose();state.scene=null;prepared=false}
    }
  }
  function exit(){
    const wasActive=state.active;
    stopAnimalPeeks();
    state.loading=null;state.active=false;state.settled=false;state.entering=false;state.startedAt=null;
    clearTimeline();
    if(state.raf)cancelAnimationFrame(state.raf);state.raf=0;state.last=0;
    root.classList.remove('is-tennis-loading','is-tennis-mode','is-tennis-ball','is-tennis-sun-out','is-tennis-scene-out','is-tennis-title','is-tennis-court','is-tennis-score','is-court-home-scene');
    button.classList.remove('is-loading');button.removeAttribute('aria-disabled');status.textContent='';
    // Keep the prepared court for a fast subsequent activation.
    if(state.scene)state.scene.showFinal();
    if(marker){stopBallMotion();marker.remove();marker=null;ballAngle=0}
    root.style.removeProperty('--tennis-title-x');root.style.removeProperty('--tennis-title-y');root.style.removeProperty('--tennis-title-scale');
    root.style.removeProperty('--tennis-court-x');
    root.style.removeProperty('--court-home-opacity');
    ['--tennis-about-dx','--tennis-about-dy'].forEach(p=>root.style.removeProperty(p));
    score.style.removeProperty('--score-y');score.style.removeProperty('--score-angle')
    if(wasActive)document.dispatchEvent(new Event('tennismodeexit'));
  }
  function returnToClassic(){
    const moveFocus=document.activeElement===classicButton;
    if(root.dataset.page==='home')document.dispatchEvent(new Event('requestaboutclose'));
    exit();status.textContent='Classic Mode.';
    if(moveFocus){
      const homeTrigger=root.dataset.page==='home'&&!document.querySelector('.hero.is-about');
      (homeTrigger?button:document.querySelector('.side-nav__link.is-active'))?.focus();
    }
  }
  button.addEventListener('click',activate);
  classicButton.addEventListener('click',returnToClassic);
  let sceneSection='home',navigationUntil=0;
  function setSceneSection(section){
    sceneSection=section;
    root.classList.toggle('is-court-home-scene',section==='home');
  }
  function updateHomeCourtFade(){
    if(!state.active)return;
    const progress=clamp((window.scrollY/Math.max(1,innerHeight)-.05)/.20);
    const eased=progress*progress*(3-2*progress);
    root.style.setProperty('--court-home-opacity',String(1-(1-.26)*eased));
    if(!state.settled||performance.now()<navigationUntil)return;
    let next='home';
    for(const section of document.querySelectorAll('.pages > .page')){
      if(section.getBoundingClientRect().top<=innerHeight*.65)next=section.id;
    }
    if(next!==sceneSection){
      setSceneSection(next);state.scene.goTo(next,reduce.matches);state.dirty=true;wake();
    }
  }
  addEventListener('scroll',updateHomeCourtFade,{passive:true});
  document.querySelectorAll('.side-nav__link, .status-bar__name').forEach(link=>{
    link.addEventListener('click',()=>{navigationUntil=performance.now()+700},true);
  });
  updateHomeCourtFade();
  addEventListener('keydown',e=>{if(e.key==='Escape'&&state.active)returnToClassic();else if(e.key==='Escape'&&state.loading)exit()});
  document.addEventListener('sitepagechange',e=>{
    if(!state.active)return;
    if(!state.settled)finalNow();
    if(e.detail==='home')requestAnimationFrame(()=>{if(state.active&&root.dataset.page==='home'){layout();wake()}});
    if(performance.now()<navigationUntil||sceneSection===e.detail){
      if(sceneSection!==e.detail)state.scene.goTo(e.detail,reduce.matches);
      setSceneSection(e.detail);
    }
    state.dirty=true;positionMarker(true);wake()
  });
  addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(state.active){layout();wake()}},120)},{passive:true});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)stopAnimalPeeks();
    else if(state.active){startAnimalPeeks();wake()}
  });
  reduce.addEventListener('change',()=>{
    if(!state.active)return;
    if(reduce.matches){stopAnimalPeeks();stopBallMotion();finalNow();state.scene.goTo(root.dataset.page,true)}
    else startAnimalPeeks();
  });
  // Prepare the local scene during idle time. Hover/focus also starts the
  // same shared load, so a quick click never creates duplicate renderers.
  const prepare=()=>{
    if(prepared||state.active||state.loading)return;
    load().then(()=>{
      if(!prepared&&!state.active&&!state.loading){
        layout();state.scene.warmUp();prepared=true;
      }
    }).catch(error=>console.warn('Tennis court preload unavailable',error));
  };
  button.addEventListener('pointerenter',prepare,{once:true});
  button.addEventListener('focus',prepare,{once:true});
  if('requestIdleCallback' in window)requestIdleCallback(prepare,{timeout:4000});
  else window.setTimeout(prepare,1800);
})();
