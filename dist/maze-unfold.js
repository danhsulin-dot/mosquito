// Unroll the original ribbon in its longitudinal UV direction. Its cross
// section is remapped with the supplied GLB vertex colours, UVs and material.
export function unfoldRibbon(THREE, ribbon, widthScale = 1) {
  const geometry=ribbon.geometry,positions=geometry.attributes.position,uv=geometry.attributes.uv;
  const rows=[];let row=[];
  for(let i=0;i<positions.count;i++){
    if(row.length&&Math.abs(uv.getX(i)-uv.getX(row[0]))>.000001){rows.push(row);row=[];}
    row.push(i);
  }
  if(row.length)rows.push(row);
  const samples=rows.map(indices=>{
    const mid=indices.filter(i=>Math.abs(uv.getY(i)-.5)<.00001);
    if(mid.length!==2)throw new Error('Incomplete path cross-section data');
    const top=new THREE.Vector3().fromBufferAttribute(positions,mid[0]).applyMatrix4(ribbon.matrixWorld);
    const bottom=new THREE.Vector3().fromBufferAttribute(positions,mid[1]).applyMatrix4(ribbon.matrixWorld);
    const center=top.clone().add(bottom).multiplyScalar(.5),normal=top.clone().sub(bottom).normalize();
    const side=new THREE.Vector3().fromBufferAttribute(positions,indices[0]).applyMatrix4(ribbon.matrixWorld).sub(center).normalize();
    return{indices,center,normal,side};
  });
  const lengths=[0];for(let i=1;i<samples.length;i++)lengths.push(lengths[i-1]+samples[i].center.distanceTo(samples[i-1].center));
  const sourceLength=lengths.at(-1),span=Math.max(52,Math.min(76,sourceLength*.84));
  const centerAt=u=>new THREE.Vector3((u-.5)*span,
    1.1*(1-Math.cos(6*Math.PI*u))+.3*(1-Math.cos(10*Math.PI*u)),
    (1.3*Math.sin(2*Math.PI*u)+.35*Math.sin(6*Math.PI*u))*Math.sin(Math.PI*u)**2);
  const inverse=ribbon.matrixWorld.clone().invert(),up=new THREE.Vector3(0,1,0);
  samples.forEach((sample,index)=>{
    const u=lengths[index]/sourceLength,center=centerAt(u);
    const tangent=centerAt(Math.min(1,u+.0001)).sub(centerAt(Math.max(0,u-.0001))).normalize();
    const side=tangent.clone().cross(up).normalize();
    side.applyAxisAngle(tangent,.12*Math.sin(4*Math.PI*u)*Math.sin(Math.PI*u)**2);
    const normal=side.clone().cross(tangent).normalize();
    const sideTilt=sample.normal.dot(sample.side);
    for(const i of sample.indices){
      const offset=new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(ribbon.matrixWorld).sub(sample.center);
      const elevation=offset.dot(sample.normal);
      const centerSide=elevation*sideTilt;
      const lateral=centerSide+(offset.dot(sample.side)-centerSide)*widthScale;
      const point=center.clone().addScaledVector(side,lateral).addScaledVector(normal,elevation).applyMatrix4(inverse);
      positions.setXYZ(i,point.x,point.y,point.z);
    }
  });
  positions.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return{sourceLength,span,widthScale,rows:rows.length,vertices:positions.count,colours:geometry.attributes.color?.count||0};
}
