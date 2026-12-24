/* Procedural court rendering. Requires the local Three.js build. */
(() => {
  const T = window.THREE;
  const C = { length:23.77, width:10.97, singles:8.23, service:6.4, margin:.07, thickness:.55, netHeight:1.5, netSag:.16, blue:'#2467ad' };
  const SURROUND = { reach:5.2, layoutReach:4.1 };
  SURROUND.length=C.length+2*SURROUND.reach;
  SURROUND.width=C.width+2*SURROUND.reach;
  const NAV_SECONDS=.6;
  const views = {home:[0,0,1],experience:[-3.6,1.2,2.1],hobbies:[1.2,0,2.4],more:[12.5,4.8,1.6]};
  let seed=4278;
  function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return [c,c.getContext('2d')]}
  function texture(c){const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
  function courtTexture(){
    const [c,g]=canvas(2048,945), w=c.width,h=c.height, sx=w/C.length, sy=h/C.width;
    g.fillStyle=C.blue;g.fillRect(0,0,w,h);
    // A single image-data pass supplies fine grain without thousands of
    // individual canvas draw calls during activation.
    const grain=g.getImageData(0,0,w,h),data=grain.data;
    for(let i=0;i<data.length;i+=4){
      const n=(rand()-.5)*13;
      data[i]+=n;data[i+1]+=n;data[i+2]+=n
    }
    g.putImageData(grain,0,0);
    for(const x of [w*.055,w*.945]) for(let i=0;i<35;i++){
      const y=rand()*h,r=20+rand()*65, grad=g.createRadialGradient(x,y,0,x,y,r);
      grad.addColorStop(0,'rgba(190,216,230,.045)');grad.addColorStop(1,'rgba(190,216,230,0)');
      g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2);
    }
    g.strokeStyle='#f5f7f1';g.lineWidth=.07*sy;g.lineCap='butt';
    const line=(x,y,a,b)=>{g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke()};
    const m=4;g.strokeRect(m,m,w-2*m,h-2*m);
    const inset=(C.width-C.singles)/2*sy;
    line(0,inset,w,inset);line(0,h-inset,w,h-inset);
    const left=w/2-C.service*sx,right=w/2+C.service*sx;
    line(left,inset,left,h-inset);line(right,inset,right,h-inset);
    line(left,h/2,right,h/2);line(0,h/2,.1*sx,h/2);line(w-.1*sx,h/2,w,h/2);
    return texture(c)
  }
  function surroundTexture(){
    const [c,g]=canvas(2048,1024),w=c.width,h=c.height;
    const greens=['#328334','#419442','#26752d','#64a744','#398d36','#a6c985'];
    // A warm green wash under overlapping pencil strokes.
    g.globalAlpha=.62;g.fillStyle='#419239';g.fillRect(0,0,w,h);g.globalAlpha=1;
    for(let i=0;i<520;i++){
      const x=rand()*w,y=rand()*h,r=25+rand()*110;
      const a=g.createRadialGradient(x,y,0,x,y,r);a.addColorStop(0,'rgba(67,145,47,.13)');a.addColorStop(1,'rgba(67,145,47,0)');
      g.fillStyle=a;g.fillRect(x-r,y-r,r*2,r*2)
    }
    // Batch the pencil strokes by colour and opacity.
    for(let group=0;group<24;group++){
      g.beginPath();
      for(let i=0;i<2200;i++){
        const x=rand()*w,y=rand()*h,l=5+rand()*26,cross=rand()<.22;
        g.moveTo(x,y);
        g.quadraticCurveTo(x+l*.45,y-l*(cross?-.18:.3),x+l,y-l*(cross?-.55:.65))
      }
      g.strokeStyle=greens[group%greens.length];
      g.globalAlpha=.16+Math.floor(group/greens.length)*.12;
      g.lineWidth=.6+(group%4)*.42;g.stroke()
    }
    g.globalAlpha=1;g.globalCompositeOperation='destination-in';
    // Fade by distance from the court edges so the wash stays close to
    // the blue slab, including at its corners.
    const [mask,mg]=canvas(512,256), pixels=mg.createImageData(512,256);
    for(let y=0;y<256;y++) for(let x=0;x<512;x++){
      const wx=(x/511-.5)*SURROUND.length, wz=(y/255-.5)*SURROUND.width;
      const dx=Math.max(0,Math.abs(wx)-C.length/2);
      const dz=Math.max(0,Math.abs(wz)-C.width/2);
      const distance=Math.hypot(dx,dz);
      const uneven=.12*Math.sin(wx*2.1+wz)*Math.cos(wz*1.7);
      const t=Math.max(0,Math.min(1,(distance+uneven)/SURROUND.reach));
      const alpha=.88*(1-t*t*(3-2*t));
      const i=(y*512+x)*4;
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=255;
      pixels.data[i+3]=Math.round(255*alpha);
    }
    mg.putImageData(pixels,0,0);g.drawImage(mask,0,0,w,h);g.globalCompositeOperation='source-over';return texture(c)
  }
  function netTexture(){
    const [c,g]=canvas(128,128);g.strokeStyle='#253236';g.lineWidth=2.5;
    for(let i=0;i<=128;i+=16){g.beginPath();g.moveTo(i,0);g.lineTo(i,128);g.moveTo(0,i);g.lineTo(128,i);g.stroke()}
    const t=texture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(26,3);return t
  }
  function create({backCanvas}){
    const back=new T.WebGLRenderer({canvas:backCanvas,alpha:true,antialias:true,powerPreference:'high-performance'});
    back.setPixelRatio(Math.min(devicePixelRatio||1,2));back.setClearColor(0,0);
    const scene=new T.Scene(), camera=new T.OrthographicCamera();
    const owned=[];
    function mesh(geo,mat,parent=scene){const m=new T.Mesh(geo,mat);parent.add(m);owned.push(geo,mat);return m}
    const slab=mesh(new T.BoxGeometry(C.length,C.thickness,C.width),new T.MeshStandardMaterial({color:0x184b82,roughness:.95}));
    slab.position.y=-C.thickness/2-.012;
    const surface=mesh(new T.PlaneGeometry(C.length,C.width),new T.MeshStandardMaterial({map:courtTexture(),roughness:1}));
    surface.rotation.x=-Math.PI/2;
    const greenMaterial=new T.MeshBasicMaterial({map:surroundTexture(),transparent:true,depthWrite:false,side:T.DoubleSide});
    const surround=mesh(new T.PlaneGeometry(SURROUND.length,SURROUND.width),greenMaterial);
    surround.rotation.x=-Math.PI/2;surround.position.y=-.57;
    const netG=new T.PlaneGeometry(C.width+2,1,48,1),p=netG.attributes.position;
    const span=C.width+2;
    for(let i=0;i<p.count;i++){
      const z=p.getX(i),top=1.07+C.netHeight-1.5-C.netSag*(1-Math.pow(2*z/span,2));
      p.setXYZ(i,0,p.getY(i)>0?top:0,z)
    }
    netG.computeVertexNormals();
    mesh(netG,new T.MeshStandardMaterial({map:netTexture(),transparent:true,alphaTest:.15,side:T.DoubleSide,roughness:1}));
    const white=new T.MeshStandardMaterial({color:0xf4f0db,roughness:.8});
    const points=[];
    for(let i=0;i<=48;i++){const z=(i/48-.5)*span;points.push(new T.Vector3(0,1.07-C.netSag*(1-Math.pow(2*z/span,2)),z))}
    mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),48,.045,6,false),white);
    const strap=mesh(new T.BoxGeometry(.06,.92,.085),white);strap.position.y=.46;
    const metal=new T.MeshStandardMaterial({color:0x26373a,metalness:.45,roughness:.5});
    for(const z of [-span/2,span/2]){
      const post=mesh(new T.CylinderGeometry(.065,.08,1.18,12),metal);post.position.set(0,.59,z);
      const cap=mesh(new T.SphereGeometry(.085,12,8),metal);cap.position.set(0,1.18,z)
    }
    function lights(s){
      s.add(new T.HemisphereLight(0xe4f1ff,0xb2b9a4,2.0));
      const sun=new T.DirectionalLight(0xffe6bb,2.0);sun.position.set(-12,25,15);s.add(sun);
      const fill=new T.DirectionalLight(0xc1ddff,.55);fill.position.set(12,9,-12);s.add(fill)
    }
    lights(scene);
    // One instanced draw supplies the pencil streaks during the court flight.
    const streakScene=new T.Scene(),streakCamera=new T.OrthographicCamera(-1,1,1,-1,0,10);
    streakCamera.position.z=2;
    const streakGeometry=new T.BufferGeometry();
    streakGeometry.setAttribute('position',new T.Float32BufferAttribute([
      0,0,0, .5,.5,0, 1,0,0, 0,0,0, 1,0,0, .5,-.5,0
    ],3));
    const streakMaterial=new T.MeshBasicMaterial({
      color:0x568c49,transparent:true,opacity:0,side:T.DoubleSide,depthWrite:false
    });
    const streaks=new T.InstancedMesh(streakGeometry,streakMaterial,190);
    streaks.frustumCulled=false;streakScene.add(streaks);
    const streakSeeds=Array.from({length:190},()=>[rand()*Math.PI*2,rand(),rand()]);
    const dummy=new T.Object3D(),target=new T.Vector3(),cameraOffset=new T.Vector3();
    let w=1,h=1,scale=1,centerX=0,centerY=0,mobile=false,view=[0,0,1],from=[0,0,1],to=[0,0,1],travel=1,flight=1;
    function layout(o){
      w=o.width;h=o.height;mobile=o.mobile;centerX=o.cx;centerY=o.cy;scale=o.scale;
      back.setSize(w,h,false)
    }
    function goTo(id,instant=false){from=view.slice();to=(views[id]||views.home).slice();travel=instant?1:0;if(instant)view=to.slice()}
    function final(){flight=1;goTo('home',true)}
    function fly(){goTo('home',true);flight=0}
    function setFlight(progress){flight=Math.max(0,Math.min(1,progress))}
    function update(dt){
      const wasMoving=flight<1||travel<1;
      if(travel<1){travel=Math.min(1,travel+dt/NAV_SECONDS);const t=travel*travel*(3-2*travel);
        view=[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t,from[2]*Math.pow(to[2]/from[2],t)]}
      // Include the final frame so the camera lands at its exact target.
      return wasMoving
    }
    function render(){
      const ease=flight*flight*(3-2*flight);
      const s=scale*view[2]/Math.pow(120,1-ease);
      // Keep the court's projected center fixed for every flight frame.
      // Only the scale changes as it approaches.
      camera.left=-centerX/s;camera.right=(w-centerX)/s;
      camera.top=centerY/s;camera.bottom=-(h-centerY)/s;camera.near=.1;camera.far=10000;
      target.set(view[0],0,view[1]);
      camera.up.set(mobile?1:0,0,mobile?0:-1);
      cameraOffset.set(mobile?14:0,90,mobile?0:14);
      camera.position.copy(target).add(cameraOffset);camera.lookAt(target);camera.updateProjectionMatrix();
      back.autoClear=true;back.render(scene,camera);
      if(flight<1){
        for(let i=0;i<streakSeeds.length;i++){
          const [a,r,l]=streakSeeds[i],q=(r+flight*2)%1,rad=.12+q*q*1.25;
          const ox=2*centerX/w-1,oy=1-2*centerY/h;
          dummy.position.set(ox+Math.cos(a)*rad,oy+Math.sin(a)*rad,0);
          dummy.rotation.z=a;dummy.scale.set((.015+l*.12)*q,.002+l*.006,1);
          dummy.updateMatrix();streaks.setMatrixAt(i,dummy.matrix)
        }
        streaks.instanceMatrix.needsUpdate=true;
        streakMaterial.opacity=.5*Math.sin(Math.PI*flight);
        back.autoClear=false;back.clearDepth();back.render(streakScene,streakCamera);back.autoClear=true
      }
    }
    function dispose(){
      for(const o of new Set(owned)){if(o.map)o.map.dispose();if(o.bumpMap)o.bumpMap.dispose();o.dispose()}
      streakGeometry.dispose();streakMaterial.dispose();back.dispose()
    }
    return {layout,goTo,fly,setFlight,showFinal:final,update,render,dispose,
      warmUp(){back.compile(scene,camera);back.compile(streakScene,streakCamera);render()}}

  }
  window.TennisScene={create,layoutReach:SURROUND.layoutReach,surroundReach:SURROUND.reach,navigationSeconds:NAV_SECONDS};
})();
