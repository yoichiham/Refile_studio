import type { SVGProps } from 'react';

export type IconName =
  | 'markdown'
  | 'resize'
  | 'convert'
  | 'pdf-to-image'
  | 'image-to-pdf'
  | 'merge'
  | 'pages'
  | 'text'
  | 'image'
  | 'pdf'
  | 'audio'
  | 'heic'
  | 'zip-images'
  | 'zip-to-epub'
  | 'download'
  | 'copy'
  | 'lock'
  | 'unlock'
  | 'play'
  | 'check'
  | 'rotate-left'
  | 'rotate-right'
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-up'
  | 'arrow-down'
  | 'menu'
  | 'chevron'
  | 'sun'
  | 'moon'
  | 'monitor';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

/** シンプルな線画（stroke）アイコン。色は currentColor を継承。 */
export function Icon({ name, size = 18, ...rest }: IconProps) {
  const common: SVGProps<SVGSVGElement> = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...rest,
  };

  switch (name) {
    case 'menu':
      return (
        <svg {...common}>
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      );
    case 'chevron':
      return (
        <svg {...common}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      );
    case 'download':
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      );
    case 'copy':
      return (
        <svg {...common}>
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      );
    case 'lock':
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      );
    case 'unlock':
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
        </svg>
      );
    case 'play':
      return (
        <svg {...common}>
          <polygon points="6 4 20 12 6 20" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <polyline points="4 12 10 18 20 6" />
        </svg>
      );
    case 'rotate-left':
      return (
        <svg {...common}>
          <polyline points="3 4 3 10 9 10" />
          <path d="M3.5 15a9 9 0 1 0 2-9.4L3 10" />
        </svg>
      );
    case 'rotate-right':
      return (
        <svg {...common}>
          <polyline points="21 4 21 10 15 10" />
          <path d="M20.5 15a9 9 0 1 1-2-9.4L21 10" />
        </svg>
      );
    case 'arrow-left':
      return (
        <svg {...common}>
          <line x1="20" y1="12" x2="4" y2="12" />
          <polyline points="11 5 4 12 11 19" />
        </svg>
      );
    case 'arrow-right':
      return (
        <svg {...common}>
          <line x1="4" y1="12" x2="20" y2="12" />
          <polyline points="13 5 20 12 13 19" />
        </svg>
      );
    case 'arrow-up':
      return (
        <svg {...common}>
          <line x1="12" y1="20" x2="12" y2="4" />
          <polyline points="5 11 12 4 19 11" />
        </svg>
      );
    case 'arrow-down':
      return (
        <svg {...common}>
          <line x1="12" y1="4" x2="12" y2="20" />
          <polyline points="5 13 12 20 19 13" />
        </svg>
      );
    case 'text':
    case 'markdown':
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="16" y2="17" />
        </svg>
      );
    case 'image':
    case 'pdf-to-image':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
      );
    case 'resize':
      return (
        <svg {...common}>
          <polyline points="15 3 21 3 21 9" />
          <polyline points="9 21 3 21 3 15" />
          <line x1="21" y1="3" x2="14" y2="10" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      );
    case 'convert':
      return (
        <svg {...common}>
          <polyline points="17 1 21 5 17 9" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <polyline points="7 23 3 19 7 15" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
      );
    case 'pdf':
    case 'image-to-pdf':
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="12" y1="18" x2="12" y2="12" />
          <line x1="9" y1="15" x2="15" y2="15" />
        </svg>
      );
    case 'merge':
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M6 9v6" />
          <path d="M21 12h-9a6 6 0 0 1-6-6" />
        </svg>
      );
    case 'pages':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="3" y1="9" x2="21" y2="9" />
          <line x1="9" y1="9" x2="9" y2="21" />
        </svg>
      );
    case 'audio':
      return (
        <svg {...common}>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      );
    case 'heic':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
          <path d="M14 3l3 3-3 3" />
        </svg>
      );
    case 'zip-images':
      return (
        <svg {...common}>
          <path d="M3 5h6l2 3h10v12H3z" />
          <path d="M9 17v-5" />
          <polyline points="7 14 9 12 11 14" />
          <path d="M15 12v5" />
          <polyline points="13 15 15 17 17 15" />
        </svg>
      );
    case 'zip-to-epub':
      return (
        <svg {...common}>
          <path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2z" />
          <path d="M12 6v14" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <line x1="12" y1="2" x2="12" y2="4" />
          <line x1="12" y1="20" x2="12" y2="22" />
          <line x1="4.2" y1="4.2" x2="5.6" y2="5.6" />
          <line x1="18.4" y1="18.4" x2="19.8" y2="19.8" />
          <line x1="2" y1="12" x2="4" y2="12" />
          <line x1="20" y1="12" x2="22" y2="12" />
          <line x1="4.2" y1="19.8" x2="5.6" y2="18.4" />
          <line x1="18.4" y1="5.6" x2="19.8" y2="4.2" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      );
    case 'monitor':
      return (
        <svg {...common}>
          <rect x="2" y="4" width="20" height="13" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      );
    default: {
      // IconName に追加したのに case を書き忘れると、ここで型エラーになる
      // （書き忘れは実行時に「無言で何も描画されない」形で現れるため）。
      const exhaustiveCheck: never = name;
      return exhaustiveCheck;
    }
  }
}
