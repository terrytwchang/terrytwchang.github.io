const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../js/tennis-ball-motion.js');

test('hops start at the previous position and settle on the line',()=>{
  for(const [x,y] of [[0,160],[0,-160],[20,80],[-15,-75]]){
    const plan=create({x,y}),start=plan.sample(0),end=plan.sample(plan.duration);
    assert.equal(start.x,x);assert.equal(start.y,y);
    assert.ok(Math.abs(end.x)<1e-8&&Math.abs(end.y)<1e-8);
    assert.ok(Math.abs(end.vx)<1e-8&&Math.abs(end.vy)<1e-8);
    assert.equal(end.done,true);
  }
});

test('a retargeted hop keeps its incoming velocity',()=>{
  const first=create({x:0,y:160}),moving=first.sample(.19);
  const second=create({x:moving.x+8,y:moving.y-50,vx:moving.vx,vy:moving.vy,angle:moving.angle,omega:moving.omega});
  const start=second.sample(0);
  assert.ok(Math.abs(start.vx-moving.vx)<1e-8);
  assert.ok(Math.abs(start.vy-moving.vy)<1e-8);
  assert.equal(start.angle,moving.angle);
  assert.ok(Math.abs(start.omega-moving.omega)<1e-8);
});

test('samples remain finite at different display refresh rates',()=>{
  const plan=create({x:12,y:-140});
  for(const hz of [60,90,120,144]){
    for(let t=0;t<plan.duration;t+=1/hz){
      const s=plan.sample(t);
      for(const value of [s.x,s.y,s.vx,s.vy,s.angle,s.omega,s.sx,s.sy])assert.ok(Number.isFinite(value));
    }
  }
});
