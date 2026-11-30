// Distance along the ribbon is the only free coordinate: the ball cannot leave it.
export function createRailMotion(length, checkpoints, {continuous=false,waterLength=0}={}) {
  // Keep the slope response close to the original roll, with only a small
  // increase in weight. Deliberate wheel input must still climb every slope.
  const rollingGravity=(5/7)*10.8,forwardLimit=12,reverseLimit=-8;
  const waterBoundary=Number.isFinite(waterLength)?Math.max(0,Math.min(length,waterLength)):0;
  let forwardUntil=-Infinity;
  let waterDriveVelocity=0,waterHoldUntil=-Infinity,waterSettleUntil=-Infinity;
  const state = {mode:'arrival', distance:0, velocity:0, checkpointIndex:-1,
    heldAt:0, lastInputAt:-Infinity, acceleration:0};
  function hold(mode, now) {
    state.mode=mode;state.velocity=0;state.acceleration=0;state.heldAt=now;
    forwardUntil=-Infinity;
    waterDriveVelocity=0;waterHoldUntil=waterSettleUntil=-Infinity;
    // Discard momentum from both the ball and an unfinished wheel gesture.
    state.lastInputAt=now;
  }
  function input(delta, now) {
    const gap=now-state.lastInputAt;state.lastInputAt=now;
    if(!['start','rolling','checkpoint','finish'].includes(state.mode))return false;
    if(waterBoundary>0&&state.distance<waterBoundary-.000001) {
      if(state.mode!=='rolling') {
        if(now-state.heldAt<.36||gap<.12)return false;
        state.mode='rolling';
      }
      if(!Number.isFinite(delta)||delta===0)return false;
      const strength=Math.min(Math.abs(delta),600)/600;
      const base=delta>0?3.1:2.4,peak=delta>0?10:8;
      waterDriveVelocity=Math.sign(delta)*(base+(peak-base)*strength);
      waterHoldUntil=now+.1;waterSettleUntil=waterHoldUntil+.15;
      state.velocity=waterDriveVelocity;state.acceleration=0;
      // This has no effect while the bead is on water, but lets the same
      // forward wheel gesture hand off naturally at the ribbon seam.
      forwardUntil=delta>0?now+.36:-Infinity;
      return true;
    }
    if(state.mode!=='rolling') {
      if(now-state.heldAt<.36 || gap<.12)return false;
      if(state.mode==='finish'){state.mode='departure';return true;}
      state.mode='rolling';
      state.velocity=3.1+Math.min(Math.abs(delta),600)/600*4.8;
      forwardUntil=now+.36;
    } else {
      const impulse=1.1+Math.min(Math.abs(delta),600)/600*3.5;
      state.velocity=Math.max(reverseLimit,Math.min(forwardLimit,state.velocity+Math.sign(delta)*impulse));
      forwardUntil=delta>0?now+.36:-Infinity;
    }
    return true;
  }
  function step(dt, now, tangentY) {
    if(state.mode!=='rolling')return;
    const count=Math.max(1,Math.ceil(dt*120)),h=dt/count;
    const floor=state.checkpointIndex<0?0:checkpoints[state.checkpointIndex];
    const goal=checkpoints[state.checkpointIndex+1]??length;
    for(let i=0;i<count;i++) {
      if(waterBoundary>0&&state.distance<waterBoundary-.000001) {
        // Water has no slope, gravity or artificial cruise. Each wheel event
        // directly sets a brief drive, followed by a deterministic soft stop.
        const previousVelocity=state.velocity;
        if(now<=waterHoldUntil)state.velocity=waterDriveVelocity;
        else if(now<waterSettleUntil) {
          const t=Math.max(0,Math.min(1,(now-waterHoldUntil)/.15));
          const fade=1-t*t*(3-2*t);
          state.velocity=waterDriveVelocity*fade;
        } else {
          waterDriveVelocity=0;state.velocity=0;
        }
        state.acceleration=(state.velocity-previousVelocity)/Math.max(.000001,h);
        const candidate=state.distance+state.velocity*h;
        const waterGoal=Math.min(waterBoundary,goal);
        if(candidate>=waterGoal-.0003) {
          state.distance=waterGoal;
          if(waterGoal===goal) {
            if(goal===length)hold(continuous?'departure':'finish',now);
            else {state.checkpointIndex++;hold('checkpoint',now);}
            return;
          }
          // Preserve the drive velocity across the shared sample. Subsequent
          // substeps use the untouched rolling physics below.
          waterDriveVelocity=0;waterHoldUntil=waterSettleUntil=-Infinity;
          state.acceleration=0;
          continue;
        }
        const waterFloor=Math.max(0,floor);
        state.distance=Math.max(waterFloor,candidate);
        if(candidate<waterFloor&&state.velocity<0) {
          state.velocity=0;state.acceleration=0;waterDriveVelocity=0;
          waterHoldUntil=waterSettleUntil=-Infinity;
        }
        continue;
      }
      // A solid sphere rolls faster downhill and loses speed uphill. Wheel
      // input supplies an impulse; there is deliberately no artificial cruise.
      state.acceleration=-rollingGravity*tangentY(state.distance)-.16*state.velocity;
      state.velocity=Math.max(reverseLimit,Math.min(forwardLimit,state.velocity+state.acceleration*h));
      // While the visitor is actively nudging forwards, a steep rotated section
      // can slow the marble but cannot trap it against the checkpoint. Once
      // input stops, the ordinary slope acceleration takes over again.
      if(now<=forwardUntil)state.velocity=Math.max(1.6,state.velocity);
      if(!continuous && state.velocity>0 && goal-state.distance<.65)
        state.velocity=Math.min(state.velocity,Math.sqrt(44*Math.max(.00001,goal-state.distance)));
      const candidate=state.distance+state.velocity*h;
      if(candidate>=goal-.0003) {
        state.distance=goal;
        if(goal===length)hold(continuous?'departure':'finish',now);
        else {state.checkpointIndex++;hold('checkpoint',now);}
        return;
      }
      state.distance=Math.max(floor,candidate);
      if(candidate<floor&&state.velocity<0)state.velocity=0;
    }
  }
  return {state,input,step,land:now=>hold('start',now),
    reset(){forwardUntil=-Infinity;waterDriveVelocity=0;waterHoldUntil=waterSettleUntil=-Infinity;
      Object.assign(state,{mode:'arrival',distance:0,velocity:0,checkpointIndex:-1,
      heldAt:0,lastInputAt:-Infinity,acceleration:0});}};
}
