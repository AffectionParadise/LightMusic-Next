// 三间房反复着色和移动。仅在建房时合并同一父节点内、局部变换固定的不透明方块。
// 保留原材质引用，两个刻度环继续独立反向旋转。透明辉光、台阶和动态歌词仍由原场景排序。
export function adaptPortalStage(html, replace) {
    const anchor = '  scene.add(g);\n  g.position.z = -themeIdx * D;';
    return replace(html, anchor, `  function batchBoxes(parent, material) {
    if (material.transparent) return;
    var boxes = parent.children.filter(function (child) {
      return child.geometry === BOX && child.material === material && !child.isInstancedMesh;
    });
    if (boxes.length < 2) return;
    var batch = new THREE.InstancedMesh(BOX, material, boxes.length);
    for (var i = 0; i < boxes.length; i++) {
      var box = boxes[i];
      box.updateMatrix();
      batch.setMatrixAt(i, box.matrix);
      parent.remove(box);
    }
    parent.add(batch);
  }
  batchBoxes(g, wallMat);
  batchBoxes(g, edgeMat);
  batchBoxes(fg, frameCoreMat);
  batchBoxes(room.tickA, tickMat);
  batchBoxes(room.tickB, tickMat);
  batchBoxes(coldGroup, pillarMat);
  batchBoxes(warmGroup, slabMatW);
${anchor}`);
}
