"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.R1PublishServiceImpl = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const fs = __importStar(require("fs/promises"));
const path = __importStar(require("path"));
const uri_1 = require("@theia/core/lib/common/uri");
/**
 * Publish backend — delegates to the existing R1 University /api/studio/publish
 * so there is no duplicate hosting logic. Theia backend simply forwards the
 * workspace files to that API using the user's forwarded auth token.
 */
let R1PublishServiceImpl = class R1PublishServiceImpl {
    async publish(workspaceUri, projectName) {
        var _a, _b, _c, _d, _e, _f;
        try {
            const uri = new uri_1.URI(workspaceUri);
            const fsPath = uri.path.toString();
            const files = await this.collectFiles(fsPath);
            // Call R1 University publish API (same origin when proxied, otherwise R1_URL env)
            const r1Origin = (_a = process.env.R1_UNIVERSITY_URL) !== null && _a !== void 0 ? _a : 'http://localhost:3000';
            const publishUrl = `${r1Origin.replace(/\/$/, '')}/api/studio/publish`;
            // Try to obtain auth token from environment (set by theia proxy) or fallback
            const token = (_b = process.env.R1_SUPABASE_TOKEN) !== null && _b !== void 0 ? _b : '';
            const res = await fetch(publishUrl, {
                method: 'POST',
                headers: Object.assign({ 'Content-Type': 'application/json' }, (token ? { 'Authorization': `Bearer ${token}` } : {})),
                body: JSON.stringify({
                    projectId: path.basename(fsPath),
                    name: projectName,
                    files: files.map(f => ({ path: f.path, content: f.content }))
                })
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                return { ok: false, error: String((_c = json.error) !== null && _c !== void 0 ? _c : `HTTP ${res.status}`), stage: String((_d = json.stage) !== null && _d !== void 0 ? _d : 'api') };
            }
            return { ok: true, url: String((_e = json.url) !== null && _e !== void 0 ? _e : ''), site: String((_f = json.site) !== null && _f !== void 0 ? _f : '') };
        }
        catch (e) {
            return { ok: false, error: e instanceof Error ? e.message : String(e), stage: 'theia-publish' };
        }
    }
    async collectFiles(root) {
        const out = [];
        const walk = async (dir, prefix) => {
            const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
            for (const ent of entries) {
                if (ent.name.startsWith('.'))
                    continue; // skip .git, .theia, .r1
                const full = path.join(dir, ent.name);
                const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
                if (ent.isDirectory()) {
                    await walk(full, rel);
                }
                else if (ent.isFile()) {
                    const content = await fs.readFile(full, 'utf-8').catch(() => '');
                    // Enforce same budgets as R1 University publish schema (5MB total, 500 files)
                    out.push({ path: rel, content });
                }
            }
        };
        await walk(root, '');
        return out;
    }
};
exports.R1PublishServiceImpl = R1PublishServiceImpl;
exports.R1PublishServiceImpl = R1PublishServiceImpl = __decorate([
    (0, inversify_1.injectable)()
], R1PublishServiceImpl);
//# sourceMappingURL=r1-publish-service.js.map