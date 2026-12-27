// prompt.js 가 쓰는 계산 묶음 (화면 없이 node 에서도 시험할 수 있게 분리)
import { val, aimHeight, byId } from './model.js';
export { val, byId, clipOut, layout, heading, folderOf, lab, poseAt, isPerson, tall, actionOf, subject, subjectName } from './model.js';
export function targetPos(pr, cam, t) { const o = byId(pr, cam.target); return [val(o, 'pos.x', t), val(o, 'pos.y', t) + aimHeight(o, cam, t), val(o, 'pos.z', t)]; }
