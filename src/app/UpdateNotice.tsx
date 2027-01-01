import { useEffect, useState } from 'react';
import { applyUpdate, watchForUpdate } from './appUpdate';

/** 新しい版が公開されたことを知らせる帯。切り替えるかどうかは利用者が選ぶ。 */
export function UpdateNotice() {
  const [ready, setReady] = useState(false);
  useEffect(() => watchForUpdate(() => setReady(true)), []);

  if (!ready) return null;
  return (
    <div className="notice-bar update-notice" role="status">
      <span>新しい版があります。再読み込みすると切り替わります（作業中の内容は消えます）。</span>
      <button type="button" className="btn" onClick={() => void applyUpdate()}>
        再読み込み
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => setReady(false)}>
        あとで
      </button>
    </div>
  );
}
