import fs from "node:fs";
import path from "node:path";

export type AccountMode = "balanced" | "sequential";
export type ServiceTierMode = "default" | "fast";

export interface ProxySettings {
  accountMode: AccountMode;
  serviceTier: ServiceTierMode;
}

const DEFAULT_SETTINGS: ProxySettings = {
  accountMode: "balanced",
  serviceTier: "default"
};

function isAccountMode(value: unknown): value is AccountMode {
  return value === "balanced" || value === "sequential";
}

function isServiceTierMode(value: unknown): value is ServiceTierMode {
  return value === "default" || value === "fast";
}

export class SettingsService {
  private settings: ProxySettings = DEFAULT_SETTINGS;

  constructor(private readonly settingsFile: string) {
    fs.mkdirSync(path.dirname(this.settingsFile), { recursive: true });
    this.load();
  }

  get() {
    return this.settings;
  }

  update(input: Partial<ProxySettings>) {
    this.settings = {
      ...this.settings,
      accountMode: isAccountMode(input.accountMode) ? input.accountMode : this.settings.accountMode,
      serviceTier: isServiceTierMode(input.serviceTier) ? input.serviceTier : this.settings.serviceTier
    };
    this.save();
    return this.settings;
  }

  private load() {
    if (!fs.existsSync(this.settingsFile)) {
      this.save();
      return;
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.settingsFile, "utf8")) as Partial<ProxySettings>;
      this.settings = {
        ...DEFAULT_SETTINGS,
        accountMode: isAccountMode(parsed.accountMode) ? parsed.accountMode : DEFAULT_SETTINGS.accountMode,
        serviceTier: isServiceTierMode(parsed.serviceTier) ? parsed.serviceTier : DEFAULT_SETTINGS.serviceTier
      };
    } catch {
      this.settings = DEFAULT_SETTINGS;
      this.save();
    }
  }

  private save() {
    fs.writeFileSync(this.settingsFile, `${JSON.stringify(this.settings, null, 2)}\n`);
  }
}
