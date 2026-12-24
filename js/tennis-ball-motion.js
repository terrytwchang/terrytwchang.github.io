/* Time-based motion for the navigation ball. Coordinates use screen pixels, y down. */
(() => {
  'use strict';
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function create({x,y,vx,vy,angle=0,omega,duration=.6}) {
    const distance=Math.hypot(x,y);
    duration=clamp(duration,.45,1.2);
    const roll=.065,air=duration-roll,restitution=.48;
    const apex=Math.min(y,0)-clamp(13+distance*.065,13,32);
    const rise=Math.sqrt(2*(y-apex)),fall=Math.sqrt(-2*apex);
    const rootG=(rise+fall*(1+2*restitution+2*restitution**2))/air;
    const g=rootG*rootG,launch=-rise*rootG,impact=fall*rootG;
    const flight=(rise+fall)/rootG;
    const bounce1=2*restitution*impact/g,bounce2=2*restitution**2*impact/g;
    const land2=flight+bounce1,land3=land2+bounce2;
    const speedX=-x/(land3+roll/2);
    const direction=Math.abs(x)>8?Math.sign(-x):Math.sign(-y)||1;
    const spin=direction*clamp(distance*.075,3,18)*180/Math.PI;
    // A slight sideways curve makes near-vertical hops legible at this scale.
    const curve=-clamp(distance*.075,0,15)*Math.max(0,1-Math.abs(x)/20);
    // On a new selection, blend the previous velocity into the launch velocity.
    const blend=.05,correctionX=Number.isFinite(vx)?vx-speedX:0;
    const correctionY=Number.isFinite(vy)?vy-launch:0;
    const correctionSpin=Number.isFinite(omega)?omega-spin:0;
    function sample(time) {
      const t=clamp(time,0,duration);
      let px,py,dx,dy,rotation,angular,sx=1,sy=1;
      if(t<flight){
        px=x+speedX*t;py=y+launch*t+.5*g*t*t;
        dx=speedX;dy=launch+g*t;rotation=angle+spin*t;angular=spin;
        const p=t/flight;
        px+=curve*Math.sin(Math.PI*p)**2;
        dx+=curve*Math.PI*Math.sin(2*Math.PI*p)/flight;
      } else if(t<land2){
        const u=t-flight,v=-restitution*impact;
        px=x+speedX*t;py=v*u+.5*g*u*u;dx=speedX;dy=v+g*u;
        rotation=angle+spin*(flight+.78*u);angular=spin*.78;
      } else if(t<land3){
        const u=t-land2,v=-(restitution**2)*impact;
        px=x+speedX*t;py=v*u+.5*g*u*u;dx=speedX;dy=v+g*u;
        rotation=angle+spin*(flight+.78*bounce1+.6*u);angular=spin*.6;
      } else {
        const u=clamp((t-land3)/roll,0,1),remaining=1-u;
        px=-speedX*roll/2*remaining*remaining;py=0;
        dx=speedX*remaining;dy=0;
        rotation=angle+spin*(flight+.78*bounce1+.6*bounce2+.45*roll*(u-u*u/2));angular=spin*.45*remaining;
      }
      if(t<blend){
        const u=t/blend,k=t*(1-u)**2,dk=(1-u)*(1-3*u);
        px+=correctionX*k;py+=correctionY*k;dx+=correctionX*dk;dy+=correctionY*dk;
        rotation+=correctionSpin*k;angular+=correctionSpin*dk;
      }
      // A short compression at each impact, with nearly conserved area.
      for(const [hit,strength] of [[flight,.11],[land2,.065],[land3,.035]]){
        const u=(t-hit)/.018;
        if(Math.abs(u)<1){const compression=strength*(1-u*u)**2;sy-=compression;sx+=compression*.65}
      }
      return {x:px,y:py,vx:dx,vy:dy,angle:rotation,omega:angular,sx,sy,done:time>=duration};
    }
    return {duration,sample};
  }
  const api={create};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else globalThis.TennisBallMotion=api;
})();
