import catalog from '../../public/fig-sizes/index.json';
const base=import.meta.env.BASE_URL.replace(/\/?$/,'/');
export const figureSizes=(url)=>catalog[url.split('/fig/').pop()]?.map(([w,p])=>base+p+' '+w+'w').join(', ');
