import { levelFromExperience } from '../configs/progressionConfig.js';
import { ACHIEVEMENTS, applyRunProgression, getAchievementCatalog } from '../core/runProgression.js';

export class AchievementSystem {
  constructor({ eventBus, saveManager }) {
    this.eventBus = eventBus;
    this.saveManager = saveManager;
    this.profile = null;
    this.runKills = 0;
    this.unsubscribe = this.eventBus?.on?.('enemy:killed', () => { this.runKills += 1; });
  }

  async init() {
    this.profile = this.saveManager.getProfile?.() ?? await this.saveManager.load?.();
    return this.profile;
  }

  beginRun() {
    this.runKills = 0;
  }

  async finishRun(victory, stats = {}) {
    const result = {
      ...stats, victory: victory === true, kills: stats.kills ?? this.runKills,
      deaths: stats.deaths ?? Number(victory !== true), xp: stats.xp ?? stats.experience ?? 0,
    };
    let progress;
    const buildNext = (current) => {
      progress = applyRunProgression(current ?? this.profile ?? {}, result);
      return progress.profile;
    };
    if (typeof this.saveManager.updateProfile === 'function') {
      this.profile = await this.saveManager.updateProfile(buildNext);
    } else {
      const next = buildNext(this.saveManager.getProfile?.());
      this.profile = await this.saveManager.save?.(next) ?? next;
    }
    const outcome = { ...progress, profile: this.profile };
    for (const achievement of outcome.unlocked) this.eventBus?.emit?.('achievement:unlocked', achievement);
    this.eventBus?.emit?.('progression:updated', outcome);
    return outcome;
  }

  getCatalog() {
    return getAchievementCatalog(this.saveManager.getProfile?.() ?? this.profile ?? {});
  }

  getProfile() {
    return this.saveManager.getProfile?.() ?? this.profile;
  }

  dispose() {
    this.unsubscribe?.();
  }
}

export { ACHIEVEMENTS, levelFromExperience };
export default AchievementSystem;
