// Two-tier stacked linear selector with shared center marker, inertial drag snapping, and dynamic Fav category.

export function createRailSelector({
  catRail,
  catTrack,
  subRail,
  subTrack,
  categories,
  filters,
  filterById,
  state,
  onSync,
  onToast,
}) {
  function getCatItems() {
    const base = [{ id: 'normal', label: 'Normal' }];
    if (state.favorites && state.favorites.length > 0) {
      base.push({ id: 'fav', label: '★ Fav' });
    }
    return [...base, ...categories];
  }

  function subItemsForCatIndex(catIdx) {
    const catItems = getCatItems();
    const cat = catItems[catIdx] || catItems[0];
    if (cat.id === 'normal') return [filterById.get('normal')];
    if (cat.id === 'fav') {
      return state.favorites.map((id) => filterById.get(id)).filter(Boolean);
    }
    return filters.filter((f) => f.cat === cat.id);
  }

  function railOffsetForFloat(rail, track, floatIdx) {
    const btns = track.children;
    if (!btns.length) return 0;
    const max = btns.length - 1;
    const clamped = Math.max(0, Math.min(max, floatIdx));
    const lo = Math.floor(clamped);
    const hi = Math.min(max, lo + 1);
    const t = clamped - lo;
    const loCenter = btns[lo].offsetLeft + btns[lo].offsetWidth * 0.5;
    const hiCenter = btns[hi].offsetLeft + btns[hi].offsetWidth * 0.5;
    const center = loCenter + (hiCenter - loCenter) * t;
    return rail.clientWidth * 0.5 - center;
  }

  function positionRail(rail, track, floatIdx, animate = true) {
    track.classList.toggle('no-anim', !animate);
    const tx = railOffsetForFloat(rail, track, floatIdx);
    track.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`;
  }

  function nearestIndexForTx(rail, track, tx) {
    const btns = track.children;
    if (!btns.length) return 0;
    const viewCenter = rail.clientWidth * 0.5 - tx;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < btns.length; i++) {
      const c = btns[i].offsetLeft + btns[i].offsetWidth * 0.5;
      const d = Math.abs(c - viewCenter);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function syncActiveClasses() {
    const catBtns = catTrack.children;
    for (let i = 0; i < catBtns.length; i++) {
      const active = i === state.catIndex;
      catBtns[i].classList.toggle('active', active);
      catBtns[i].setAttribute('aria-selected', String(active));
    }
    const items = subItemsForCatIndex(state.catIndex);
    const subBtns = subTrack.children;
    for (let i = 0; i < subBtns.length; i++) {
      const f = items[i];
      const active = !!f && i === state.subIndex && state.filterId === f.id;
      subBtns[i].classList.toggle('active', active);
      subBtns[i].setAttribute('aria-selected', String(active));
    }
  }

  function renderCatRail(animate = false) {
    const catItems = getCatItems();
    state.catIndex = Math.max(0, Math.min(catItems.length - 1, state.catIndex));
    catTrack.innerHTML = '';
    catItems.forEach((cat, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rail-item rail-item-cat';
      btn.role = 'tab';
      btn.textContent = cat.label;
      const active = i === state.catIndex;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.addEventListener('click', (e) => {
        if (e.currentTarget.dataset.dragged === '1') return;
        selectCategory(i);
      });
      catTrack.appendChild(btn);
    });
    positionRail(catRail, catTrack, state.catIndex, animate);
  }

  function renderSubRail(animate = false) {
    subTrack.innerHTML = '';
    const items = subItemsForCatIndex(state.catIndex);
    state.subIndex = Math.max(0, Math.min(Math.max(0, items.length - 1), state.subIndex));
    items.forEach((f, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rail-item rail-item-sub';
      btn.role = 'option';
      const isFav = state.favorites.includes(f.id);
      btn.textContent = `${isFav ? '★ ' : ''}${f.name}${f.stillDither ? ' *' : ''}`;
      btn.title = f.stillDither ? 'Live ordered preview; exact error diffusion on shutter' : f.name;
      const active = i === state.subIndex && state.filterId === f.id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.addEventListener('click', (e) => {
        if (e.currentTarget.dataset.dragged === '1') return;
        selectSubPreset(i, true);
      });
      subTrack.appendChild(btn);
    });
    positionRail(subRail, subTrack, state.subIndex, animate);
  }

  function selectCategory(idx) {
    const catItems = getCatItems();
    const clamped = Math.max(0, Math.min(catItems.length - 1, idx));
    const cat = catItems[clamped];
    state.catIndex = clamped;
    // Reset lower sub-preset rail cleanly whenever category changes.
    state.subIndex = 0;

    if (cat.id === 'normal') {
      state.filterId = 'normal';
      state.strength = 100;
      onToast('Reset to Normal');
    } else {
      const first = subItemsForCatIndex(clamped)[0];
      if (first) {
        state.filterId = first.id;
        if (first.stillDither) onToast('Exact diffusion runs on shutter');
      }
    }

    if (navigator.vibrate) navigator.vibrate(6);
    syncActiveClasses();
    positionRail(catRail, catTrack, state.catIndex, true);
    renderSubRail(false);
    onSync();
  }

  function selectSubPreset(idx, allowNormalToggle = false) {
    const items = subItemsForCatIndex(state.catIndex);
    if (!items.length) return;
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    const f = items[clamped];
    state.subIndex = clamped;

    if (allowNormalToggle && f.id === 'normal') {
      state.filterId = 'normal';
      state.strength = 100;
      onToast('Reset to Normal');
    } else {
      state.filterId = f.id;
      if (f.stillDither) onToast('Exact diffusion runs on shutter');
    }

    if (navigator.vibrate) navigator.vibrate(6);
    syncActiveClasses();
    positionRail(subRail, subTrack, state.subIndex, true);
    onSync();
  }

  function jumpToFilter(filterId) {
    const f = filterById.get(filterId);
    if (!f) return;
    const catItems = getCatItems();
    const cIdx = f.id === 'normal' ? 0 : catItems.findIndex((c) => c.id === f.cat);
    if (cIdx < 0) return;
    state.catIndex = cIdx;
    const items = subItemsForCatIndex(cIdx);
    const sIdx = items.findIndex((x) => x.id === f.id);
    state.subIndex = Math.max(0, sIdx);
    state.filterId = f.id;
    renderCatRail(true);
    renderSubRail(true);
    onSync();
  }

  function refresh(prevCatId = null) {
    const catItems = getCatItems();
    const targetId = prevCatId || (catItems[state.catIndex] && catItems[state.catIndex].id);
    const nextIdx = targetId ? catItems.findIndex((c) => c.id === targetId) : -1;
    if (nextIdx >= 0) {
      state.catIndex = nextIdx;
      const items = subItemsForCatIndex(nextIdx);
      const sIdx = items.findIndex((x) => x.id === state.filterId);
      if (sIdx >= 0) state.subIndex = sIdx;
    } else {
      state.catIndex = 0;
      state.subIndex = 0;
      state.filterId = 'normal';
    }
    renderCatRail(false);
    renderSubRail(false);
  }

  function bindRailDrag(rail, track, isCat) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startTx = 0;
    let currentTx = 0;
    let lastX = 0;
    let lastT = 0;
    let vx = 0;
    let coastRaf = 0;
    let lastIdx = 0;

    const getIndex = () => (isCat ? state.catIndex : state.subIndex);
    const commit = (idx) => (isCat ? selectCategory(idx) : selectSubPreset(idx, false));
    const stopCoast = () => {
      if (coastRaf) {
        cancelAnimationFrame(coastRaf);
        coastRaf = 0;
      }
    };

    rail.addEventListener('pointerdown', (e) => {
      stopCoast();
      dragging = true;
      moved = false;
      startX = e.clientX;
      lastX = e.clientX;
      lastT = performance.now();
      vx = 0;
      startTx = railOffsetForFloat(rail, track, getIndex());
      currentTx = startTx;
      lastIdx = getIndex();
    });

    rail.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 5) {
        moved = true;
        if (rail.setPointerCapture) rail.setPointerCapture(e.pointerId);
        track.classList.add('no-anim');
        rail.classList.add('dragging');
      }
      if (!moved) return;

      const dt = Math.max(1, now - lastT);
      const instVx = (e.clientX - lastX) / dt;
      vx = vx * 0.45 + instVx * 0.55;
      lastX = e.clientX;
      lastT = now;

      const minTx = railOffsetForFloat(rail, track, track.children.length - 1) - 32;
      const maxTx = railOffsetForFloat(rail, track, 0) + 32;
      currentTx = Math.max(minTx, Math.min(maxTx, startTx + dx));
      track.style.transform = `translate3d(${currentTx.toFixed(1)}px, 0, 0)`;

      const idx = nearestIndexForTx(rail, track, currentTx);
      if (idx !== lastIdx) {
        lastIdx = idx;
        if (navigator.vibrate) navigator.vibrate(4);
      }
    });

    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      rail.classList.remove('dragging');
      if (rail.hasPointerCapture && rail.hasPointerCapture(e.pointerId)) {
        rail.releasePointerCapture(e.pointerId);
      }
      if (!moved) return;
      for (const child of track.children) child.dataset.dragged = '1';
      setTimeout(() => {
        for (const child of track.children) child.dataset.dragged = '';
      }, 80);

      const minTx = railOffsetForFloat(rail, track, track.children.length - 1);
      const maxTx = railOffsetForFloat(rail, track, 0);

      if (Math.abs(vx) > 0.14) {
        let prevT = performance.now();
        const step = (now) => {
          const dt = Math.min(32, Math.max(1, now - prevT));
          prevT = now;
          currentTx += vx * dt;
          vx *= Math.pow(0.925, dt / 16.67);
          if (currentTx < minTx || currentTx > maxTx) {
            currentTx = Math.max(minTx, Math.min(maxTx, currentTx));
            vx *= 0.35;
          }
          track.style.transform = `translate3d(${currentTx.toFixed(1)}px, 0, 0)`;
          const idx = nearestIndexForTx(rail, track, currentTx);
          if (idx !== lastIdx) {
            lastIdx = idx;
            if (navigator.vibrate) navigator.vibrate(4);
          }
          if (Math.abs(vx) > 0.05) {
            coastRaf = requestAnimationFrame(step);
          } else {
            coastRaf = 0;
            track.classList.remove('no-anim');
            commit(nearestIndexForTx(rail, track, currentTx));
          }
        };
        coastRaf = requestAnimationFrame(step);
      } else {
        track.classList.remove('no-anim');
        commit(nearestIndexForTx(rail, track, currentTx));
      }
    };

    rail.addEventListener('pointerup', end);
    rail.addEventListener('pointercancel', end);

    rail.addEventListener('wheel', (e) => {
      e.preventDefault();
      stopCoast();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 3) return;
      const steps = Math.max(1, Math.min(3, Math.round(Math.abs(delta) / 55)));
      const max = track.children.length - 1;
      const next = Math.max(0, Math.min(max, getIndex() + (delta > 0 ? steps : -steps)));
      if (next !== getIndex()) commit(next);
    }, { passive: false });
  }

  function recenter() {
    positionRail(catRail, catTrack, state.catIndex, false);
    positionRail(subRail, subTrack, state.subIndex, false);
  }

  function init() {
    renderCatRail(false);
    renderSubRail(false);
    bindRailDrag(catRail, catTrack, true);
    bindRailDrag(subRail, subTrack, false);
  }

  return { init, recenter, jumpToFilter, refresh, getCatItems };
}
