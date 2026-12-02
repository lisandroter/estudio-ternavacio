(() => {
  'use strict';

  const scene = document.getElementById('balanza-mecanica');
  const replay = document.querySelector('.assembly-replay');
  const pause = document.querySelector('.assembly-pause');
  const pauseLabel = pause.querySelector('span');
  const pauseIcon = pause.querySelector('path');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const assemblySeconds = 14;
  const assemblyAngle = 3 * 360;
  const idleDegreesPerSecond = 16;
  const outputStroke = 288;
  const pinionModule = 1.8;
  const driverTeeth = Number(scene.querySelector('[data-wheel="central"]').dataset.teeth);
  // Each output engages and seats at these angles of the driving wheel.
  const outputs = [
    {name: 'central', part: 'columna', engage: 66, seat: 730, x: 0, y: 1},
    {name: 'izquierda', part: 'izquierdo', engage: 276, seat: 984, x: -1, y: 0},
    {name: 'derecha', part: 'derecho', engage: 370, seat: assemblyAngle, x: 1, y: 0}
  ];
  const wheels = outputs.map(output => {
    const wheel = scene.querySelector('[data-wheel="' + output.name + '"]');
    const direction = output.name === 'central' ? 1 : -1;
    const ratio = direction * driverTeeth / Number(wheel.dataset.teeth);
    const radius = pinionModule * Number(wheel.dataset.pinionTeeth) / 2;
    const stroke = outputStroke * ratio;
    return {
      ...output, wheel, ratio, stroke, progress: 1,
      rest: Number(wheel.dataset.initial),
      pinion: scene.querySelector('[data-pinion="' + output.name + '"]'),
      module: scene.querySelector('[data-module="' + output.part + '"]'),
      travel: Math.abs(stroke) * Math.PI / 180 * radius
    };
  });

  const ease = fraction => fraction * fraction * (3 - 2 * fraction);
  let shaftAngle = 0;
  let run = null;
  let ready = false;
  let started = false;
  let paused = false;
  let inView = !('IntersectionObserver' in window);
  let lastTime = null;
  let frame = 0;

  function rotate(node, degrees) {
    node.setAttribute('transform', 'rotate(' + (degrees % 360).toFixed(3) + ')');
  }

  function turnWheels(degrees) {
    shaftAngle = degrees;
    for (const output of wheels) {
      rotate(output.wheel, output.rest + degrees * output.ratio);
    }
  }

  // Only the engaged pinion drives its rack. It stops once its piece is seated.
  function positionPart(output, progress) {
    if (output.progress === progress) return;
    output.progress = progress;
    const remaining = 1 - progress;
    rotate(output.pinion, output.rest - remaining * output.stroke);
    const distance = remaining * output.travel;
    const x = (output.x * distance).toFixed(3);
    const y = (output.y * distance).toFixed(3);
    output.module.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
  }

  function driveAngle(seconds) {
    if (seconds >= assemblySeconds) {
      return assemblyAngle + (seconds - assemblySeconds) * idleDegreesPerSecond;
    }
    // A cubic starts at rest and reaches exactly the ongoing speed on the last turn.
    const fraction = seconds / assemblySeconds;
    return assemblyAngle * ease(fraction)
      - idleDegreesPerSecond * assemblySeconds * fraction * fraction * (1 - fraction);
  }

  function syncControls() {
    pause.hidden = !ready || motion.matches;
    pauseLabel.textContent = paused ? 'Reanudar' : 'Pausar';
    pause.setAttribute('aria-label', paused ? 'Reanudar movimiento' : 'Pausar movimiento');
    pauseIcon.setAttribute('d', paused ? 'M4 2l9 6-9 6z' : 'M3 2h3v12H3zM10 2h3v12h-3z');
  }

  function stopClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
  }

  function showAssembled() {
    stopClock();
    run = null;
    for (const output of wheels) {
      positionPart(output, 1);
      output.module.removeAttribute('opacity');
    }
  }

  function draw() {
    if (run.reduced) {
      const step = Math.floor(run.elapsed / 0.38);
      if (step >= wheels.length - 1) return showAssembled();
      if (step !== run.step) {
        run.step = step;
        wheels.forEach((output, i) => output.module.setAttribute('opacity', i <= step ? '1' : '0'));
      }
      return;
    }

    if (run.elapsed < run.rewindSeconds) {
      const rewind = ease(run.elapsed / run.rewindSeconds);
      turnWheels(run.origin - run.rewindAngle * rewind);
      wheels.forEach((output, i) => positionPart(output, run.from[i] * (1 - rewind)));
      return;
    }

    const degrees = driveAngle(run.elapsed - run.rewindSeconds);
    turnWheels(run.origin - run.rewindAngle + degrees);
    for (const output of wheels) {
      const fraction = Math.min(1, Math.max(0, (degrees - output.engage) / (output.seat - output.engage)));
      positionPart(output, ease(fraction));
    }
  }

  function tick(now) {
    frame = 0;
    if (!run || paused || document.hidden || !inView) return;
    if (lastTime !== null) run.elapsed += (now - lastTime) / 1000;
    lastTime = now;
    draw();
    if (run) frame = requestAnimationFrame(tick);
  }

  function syncClock() {
    if (!run || paused || document.hidden || !inView) return stopClock();
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function play(manual) {
    stopClock();
    started = true;
    paused = false;
    syncControls();

    if (motion.matches) {
      showAssembled();
      if (!manual) return;
      run = {elapsed: 0, reduced: true, step: -1};
    } else {
      for (const output of wheels) output.module.removeAttribute('opacity');
      const from = wheels.map(output => output.progress);
      const spread = manual ? Math.max(...from) : 0;
      run = {
        elapsed: 0, reduced: false, from, origin: shaftAngle,
        rewindAngle: 126 * spread, rewindSeconds: 1.8 * spread
      };
    }
    draw();
    syncClock();
  }

  function startIfVisible() {
    if (ready && !started && inView && !document.hidden) play(false);
    else syncClock();
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.3;
      startIfVisible();
    }, {threshold: [0, 0.3]}).observe(scene);
  }
  document.addEventListener('visibilitychange', startIfVisible);
  motion.addEventListener('change', () => {
    showAssembled();
    started = false;
    paused = false;
    syncControls();
    startIfVisible();
  });
  replay.addEventListener('click', () => {
    if (!inView) scene.scrollIntoView({block: 'center', behavior: motion.matches ? 'instant' : 'smooth'});
    play(true);
  });
  pause.addEventListener('click', () => {
    paused = !paused;
    syncControls();
    syncClock();
  });

  // The SVG itself is complete without JavaScript or with reduced motion.
  if (!motion.matches) wheels.forEach(output => positionPart(output, 0));
  const images = Array.from(scene.querySelectorAll('image'), element => {
    const image = new Image();
    image.src = element.getAttribute('href');
    return image.decode();
  });
  Promise.all(images).then(() => {
    ready = true;
    replay.hidden = false;
    syncControls();
    startIfVisible();
  }).catch(showAssembled);
})();
