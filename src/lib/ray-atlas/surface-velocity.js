import * as T from 'three';
// The observer and sphere center stay fixed. Given the point under the cursor,
// compare its *same material direction* at two adjacent model poses. Work in
// nominal viewport CSS pixels, not in the overscanned bokeh framebuffer.
export function sphereReferenceVelocity(cam){
 const cast=new T.Raycaster(),ndc=new T.Vector2(),origin=new T.Vector3(),sphere=new T.Sphere(origin,1);
 const cur=new T.Vector3(),was=new T.Vector3(),p0=new T.Vector3(),p1=new T.Vector3(),out=new T.Vector2();
 const relative=new T.Quaternion(),inv=new T.Quaternion();let dt=0;
 function at(x,y,width,height){
   if(dt<=0||dt>.25||Math.abs(relative.w)>1-1e-13||!width||!height)return null;
   ndc.set(x*2/width,y*2/height);cast.setFromCamera(ndc,cam);
   if(!cast.ray.intersectSphere(sphere,cur))cast.ray.closestPointToPoint(origin,cur).normalize();
   was.copy(cur).applyQuaternion(relative);p0.copy(was).project(cam);p1.copy(cur).project(cam);
   return out.set((p1.x-p0.x)*width/(2*dt),(p1.y-p0.y)*height/(2*dt));
 }
 return {at,step(previous,current,seconds){dt=seconds;relative.copy(previous).multiply(inv.copy(current).invert()).normalize()}};
}
