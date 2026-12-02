(() => {
  'use strict';

  const scene = document.getElementById('balanza-mecanica');
  const replay = document.querySelector('.assembly-replay');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const driver = scene.querySelector('[data-wheel="central"]');
  const driverTeeth = Number(driver.dataset.teeth);
  const driverArc = 240;
  const pinionModule = 1.8;

  // Use the shaft angle and each pinion's pitch radius to keep the three racks in mesh.
  const wheels = Array.from(scene.querySelectorAll('[data-wheel]'), wheel => {
    const direction = wheel === driver ? 1 : -1;
    const arc = direction * driverArc * driverTeeth / Number(wheel.dataset.teeth);
    const radius = pinionModule * Number(wheel.dataset.pinionTeeth) / 2;
    return {
      wheel,
      initial: Number(wheel.dataset.initial),
      arc,
      travel: Math.abs(arc) * Math.PI / 180 * radius
    };
  });
  const travel = Object.fromEntries(wheels.map(item => [item.wheel.dataset.wheel, item.travel]));
  const parts = [
    {node: scene.querySelector('[data-module="columna"]'), x: 0, y: travel.central},
    {node: scene.querySelector('[data-module="izquierdo"]'), x: -travel.izquierda, y: 0},
    {node: scene.querySelector('[data-module="derecho"]'), x: travel.derecha, y: 0}
  ];

  let position = 1;
  function assemble(value) {
    position = value;
    for (const {wheel, initial, arc} of wheels) {
      wheel.setAttribute('transform', 'rotate(' + (initial + arc * value).toFixed(3) + ')');
    }
    for (const {node, x, y} of parts) {
      const remaining = 1 - value;
      node.setAttribute('transform', 'translate(' + (x * remaining).toFixed(3) + ' ' + (y * remaining).toFixed(3) + ')');
    }
  }

  const openingHold = 550;
  const workingStroke = 3980;
  const ease = t => t * t * (3 - 2 * t);
  let inView = !('IntersectionObserver' in window);
  let ready = false;
  let started = false;
  let run = null;
  let lastTime = null;
  let frame = 0;

  function stopClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
  }

  function finish() {
    stopClock();
    run = null;
    assemble(1);
    parts.forEach(part => part.node.removeAttribute('opacity'));
  }

  function tick(now) {
    frame = 0;
    if (!run || document.hidden || !inView) return;
    if (lastTime !== null) run.elapsed += now - lastTime;
    lastTime = now;

    if (run.reduced) {
      const step = Math.floor(run.elapsed / 380);
      parts.forEach((part, i) => part.node.setAttribute('opacity', i <= step ? '1' : '0'));
      if (step >= parts.length - 1) return finish();
    } else {
      const forwardTime = run.elapsed - run.reverseTime - openingHold;
      if (run.elapsed < run.reverseTime) {
        assemble(run.from * (1 - ease(run.elapsed / run.reverseTime)));
      } else if (forwardTime < 0) {
        assemble(0);
      } else if (forwardTime < workingStroke) {
        assemble(ease(forwardTime / workingStroke));
      } else {
        return finish();
      }
    }
    frame = requestAnimationFrame(tick);
  }

  function syncClock() {
    if (!run || !inView || document.hidden) return stopClock();
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function play(manual) {
    stopClock();
    started = true;
    parts.forEach(part => part.node.removeAttribute('opacity'));
    if (motion.matches && !manual) return finish();
    const from = manual && !motion.matches ? position : 0;
    run = {elapsed: 0, from, reverseTime: manual ? 790 * from : 0, reduced: motion.matches};
    assemble(run.reduced ? 1 : from);
    syncClock();
  }

  function startIfVisible() {
    if (ready && inView && !document.hidden && !started) play(false);
    else syncClock();
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= .30;
      startIfVisible();
    }, {threshold: [0, .30]}).observe(scene);
  }
  document.addEventListener('visibilitychange', startIfVisible);
  motion.addEventListener('change', () => {
    if (motion.matches) {
      started = true;
      finish();
    }
  });
  replay.addEventListener('click', () => {
    if (!inView) scene.scrollIntoView({block: 'center', behavior: motion.matches ? 'instant' : 'smooth'});
    play(true);
  });

  // Keep the assembled illustration as the default, even without JavaScript.
  // Decode the local renders before starting the mechanism on a first visit.
  const images = Array.from(scene.querySelectorAll('image'), element => {
    const image = new Image();
    image.src = element.getAttribute('href');
    return image.decode();
  });
  Promise.all(images).then(() => {
    ready = true;
    replay.hidden = false;
    if (!motion.matches && !started) assemble(0);
    startIfVisible();
  }).catch(finish);
})();
