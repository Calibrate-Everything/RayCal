import * as T from 'three';
// Accelerate continuous hover re-probes without replacing any calibrated triangle.
// The axes change every frame, the topology doesn't. Use compact indexed strips
// with immutable bounds and retain the original face vertices, barycentrics and UVs.
const cache=new WeakMap(),inv=new T.Matrix4(),localRay=new T.Ray(),vertex=new T.Vector3();
export function nearestAtlasHit(raycaster,mesh){
 const g=mesh.geometry,idx=g.index;if(!idx||idx.count<6000)return raycaster.intersectObject(mesh,false)[0];
 let chunks=cache.get(g);if(!chunks){chunks=[];const pos=g.attributes.position;
 for(let begin=0;begin<idx.count;begin+=384){let arr=idx.array.subarray(begin,begin+384),geo=new T.BufferGeometry(),box=new T.Box3();
 for(const [n,attr] of Object.entries(g.attributes))geo.setAttribute(n,attr);geo.setIndex(new T.BufferAttribute(arr,1));
 for(let i=0;i<arr.length;i++)box.expandByPoint(vertex.fromBufferAttribute(pos,arr[i]));
 geo.boundingBox=box.expandByScalar(1e-7);geo.boundingSphere=box.getBoundingSphere(new T.Sphere());
 chunks.push(new T.Mesh(geo,mesh.material))}cache.set(g,chunks)}
 localRay.copy(raycaster.ray).applyMatrix4(inv.copy(mesh.matrixWorld).invert());let nearest;
 const candidates=[];for(const child of chunks){if(!localRay.intersectsBox(child.geometry.boundingBox))continue;
 child.matrixWorld.copy(mesh.matrixWorld);child.material=mesh.material;candidates.length=0;child.raycast(raycaster,candidates);
 for(const hit of candidates)if(!nearest||hit.distance<nearest.distance)nearest=hit}
 return nearest
}
