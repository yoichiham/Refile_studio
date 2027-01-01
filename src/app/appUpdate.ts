/** 新しい版があるかを調べ直す間隔。開いたままのタブでも気づけるように */
const CHECK_INTERVAL_MS = 60 * 60_000;

/**
 * オフラインで使うための Service Worker を登録し、新しい版を受け取り終えたら onReady を呼ぶ。
 * 新しい版は、利用者が選ぶ（applyUpdate）か、すべてのタブを閉じるまで待たせておく。
 * 勝手に切り替えると、開いたままのタブが後から読み込む部品が消えて、変換に失敗するため。
 * 戻り値は、見張りをやめる関数。
 */
export function watchForUpdate(onReady: () => void): () => void {
  if (!('serviceWorker' in navigator)) return () => {};
  const { serviceWorker } = navigator;
  let registration: ServiceWorkerRegistration | undefined;
  let checkedAt = Date.now();

  const notifyIfWaiting = () => {
    // controller がないのは、初めて開いたときと強制再読み込みのとき。どちらも新しい版が出ている
    if (registration?.waiting && serviceWorker.controller) onReady();
  };
  const watchInstalling = () => {
    registration?.installing?.addEventListener('statechange', notifyIfWaiting);
  };
  const checkAgain = () => {
    if (document.hidden || Date.now() - checkedAt < CHECK_INTERVAL_MS) return;
    checkedAt = Date.now();
    // 通信できないときは、次の機会に調べる
    registration?.update().catch(() => {});
  };

  serviceWorker.register('./sw.js', { scope: './' }).then(
    (registered) => {
      registration = registered;
      registered.addEventListener('updatefound', watchInstalling);
      watchInstalling();
      notifyIfWaiting();
    },
    () => {
      // 登録できなくても、オフラインで使えないだけ
    },
  );
  document.addEventListener('visibilitychange', checkAgain);
  return () => document.removeEventListener('visibilitychange', checkAgain);
}

/** 新しい版に切り替えて、このタブを読み込み直す。 */
export async function applyUpdate(reload = () => location.reload()): Promise<void> {
  const { serviceWorker } = navigator;
  const waiting = (await serviceWorker.getRegistration())?.waiting;
  if (!waiting) {
    // 別のタブですでに切り替わっている
    reload();
    return;
  }
  serviceWorker.addEventListener('controllerchange', () => reload(), { once: true });
  waiting.postMessage({ type: 'SKIP_WAITING' });
}
