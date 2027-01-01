import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dropzone } from '../lib/components/Dropzone';
import { ErrorMessage } from '../lib/components/ErrorMessage';
import { matchesAccept } from '../lib/accept';
import { formatBytes } from '../lib/format';
import { handOver } from '../lib/handOver';
import { toolGroups, tools, toolsByGroup } from '../tools/registry';
import type { ToolDefinition } from '../tools/types';
import { Icon } from './icons';

export function HomePage() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<File[]>([]);

  // 狙って枠に落とさなくてもよいよう、画面のどこに落としても受け取る
  useEffect(() => {
    const receive = (e: DragEvent) => {
      const dropped = Array.from(e.dataTransfer?.files ?? []);
      if (dropped.length > 0) setFiles(dropped);
    };
    window.addEventListener('drop', receive);
    return () => window.removeEventListener('drop', receive);
  }, []);

  const openWithFiles = (tool: ToolDefinition) => {
    handOver(files);
    navigate(`/${tool.id}`);
  };

  return (
    <div className="home">
      <h1 className="home-title">Refile.studio</h1>
      <p className="home-lead">
        ブラウザだけで完結するファイル変換ユーティリティ集です。アップロードしたファイルや入力テキストはサーバーに送信されず、すべて端末内で処理されます。
      </p>

      <Dropzone
        multiple
        onFiles={setFiles}
        hint="ファイルに合わせて、使えるツールを選べます"
        selectedLabel={selectedLabel(files)}
        onClear={() => setFiles([])}
      />

      {files.length > 0 ? (
        <UsableTools files={files} onOpen={openWithFiles} />
      ) : (
        toolGroups.map((group) => (
          <section className="home-section" key={group.id}>
            <h2 className="home-section-title">
              <Icon name={group.icon} size={15} /> {group.label}
            </h2>
            <div className="tool-grid">
              {toolsByGroup(group.id).map((tool) => (
                <Link key={tool.id} to={`/${tool.id}`} className="tool-card">
                  <ToolCardContent tool={tool} />
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function selectedLabel(files: readonly File[]): string | undefined {
  if (files.length === 0) return undefined;
  if (files.length === 1) return `${files[0].name} ・ ${formatBytes(files[0].size)}`;
  return `${files.length} ファイル選択中`;
}

interface UsableToolsProps {
  files: readonly File[];
  onOpen: (tool: ToolDefinition) => void;
}

/** files のうち1つでも扱えるツールの一覧。扱えないファイルは、開いたツールが知らせる。 */
function UsableTools({ files, onOpen }: UsableToolsProps) {
  const usable = tools.filter((tool) => files.some((file) => matchesAccept(file, tool.accept)));
  if (usable.length === 0) {
    const rest = files.length > 1 ? ` ほか${files.length - 1}件` : '';
    return (
      <ErrorMessage>
        {files[0].name}
        {rest} を扱えるツールはありません
      </ErrorMessage>
    );
  }
  return (
    <section className="home-section">
      <h2 className="home-section-title">使えるツール</h2>
      <div className="tool-grid">
        {usable.map((tool) => (
          <button key={tool.id} type="button" className="tool-card" onClick={() => onOpen(tool)}>
            <ToolCardContent tool={tool} />
          </button>
        ))}
      </div>
    </section>
  );
}

function ToolCardContent({ tool }: { tool: ToolDefinition }) {
  return (
    <>
      <span className="tool-card-icon">
        <Icon name={tool.icon} size={22} />
      </span>
      <span className="tool-card-body">
        <span className="tool-card-title">{tool.title}</span>
        <span className="tool-card-desc">{tool.description}</span>
      </span>
    </>
  );
}
