import { Icon } from './icons';
import { useText } from './language';
import type { Transport } from './workshop/player';

export function SoundButton({
  player,
  title,
  onEnable,
}: {
  player: Transport;
  title: string;
  onEnable?: () => void;
}) {
  const tr = useText();
  const state = player.audioState;
  return (
    <button
      className="ks-sound"
      title={title}
      aria-label={tr('声音')}
      aria-pressed={player.sound}
      data-audio-state={state}
      onClick={() => {
        player.setSound(!player.sound);
        if (player.sound) onEnable?.();
      }}
    >
      <Icon id={player.sound ? 'on' : 'off'} />
      <span>
        {tr(state === 'unavailable' ? '声音不可用' : player.sound ? '声音已开' : '已静音')}
        {state === 'waiting' && <small>{tr('等待页面交互')}</small>}
      </span>
    </button>
  );
}
