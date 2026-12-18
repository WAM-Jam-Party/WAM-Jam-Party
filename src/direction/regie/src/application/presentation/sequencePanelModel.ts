import type { DirectorSnapshot } from '../commands/routingDirector';
import { planTransition } from '../../domain/direction/transitionPlan';
import { transitionSettings } from '../../domain/direction/transitionDefinition';

export function sequencePanelModel(direction: DirectorSnapshot) {
  const settings = direction.settings ?? transitionSettings();
  const planned = direction.targets.length ? planTransition(direction.routes, direction.selectedId, direction.targets, settings) : undefined;
  const effective = settings.order === 'staggered' ? 'Décalé' : 'Simultané';
  const order = planned?.steps.map((step) => step.screen).join(' → ') || 'aucun changement';
  const total = planned?.totalMs ?? 0;
  const active = direction.transition;
  return {
    effective, order, total,
    prepared: !direction.targets.length ? 'Cocher au moins un écran cible.'
      : !planned?.steps.length ? `C${direction.selectedId} est déjà sur ${direction.targets.length > 1 ? 'les écrans cibles' : 'l’écran cible'}.`
      : settings.order === 'staggered' ? `${settings.mode === 'virtual-travel' ? 'Trajets successifs' : effective} · ${order}\nDélai ${settings.delayMs} ms · Total ${total} ms`
      : `${effective} · ${planned.steps.length > 1 ? 'écrans' : 'écran'} ${planned.steps.map((step) => step.screen).sort((a, b) => a - b).join(', ')}\nTotal ${total} ms`,
    progress: active?.frame ? active.frame.screens.map((step) => `É${step.screen} ${Math.round(step.progress * 100)} %`).join(' · ') : '',
  };
}
