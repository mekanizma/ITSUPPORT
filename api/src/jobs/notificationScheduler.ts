import { runNotificationJobs } from '../services/notificationService.js';

const INTERVAL_MS = 30_000;
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

export function startNotificationScheduler() {
  if (timer) return;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runNotificationJobs();
    } finally {
      running = false;
    }
  };

  void tick();
  timer = setInterval(() => {
    void tick();
  }, INTERVAL_MS);
  timer.unref?.();
  console.log(`Bildirim zamanlayıcı aktif (her ${INTERVAL_MS / 1000}s).`);
}

export function stopNotificationScheduler() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
