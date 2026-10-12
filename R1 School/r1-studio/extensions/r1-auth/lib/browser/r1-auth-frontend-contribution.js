"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.R1AuthFrontendContribution = exports.R1AuthCommands = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const browser_1 = require("@theia/core/lib/browser");
const message_service_1 = require("@theia/core/lib/common/message-service");
const r1_auth_protocol_1 = require("../common/r1-auth-protocol");
var R1AuthCommands;
(function (R1AuthCommands) {
    R1AuthCommands.SIGN_OUT = { id: 'r1.auth.signOut', label: 'R1: Sign Out' };
    R1AuthCommands.OPEN_PROFILE = { id: 'r1.auth.openProfile', label: 'R1: Open Profile' };
})(R1AuthCommands || (exports.R1AuthCommands = R1AuthCommands = {}));
/**
 * R1 Auth frontend: reads Supabase session forwarded by the backend via cookie
 * (same origin when proxied) and exposes user to the workbench. No duplicate login UI.
 */
let R1AuthFrontendContribution = class R1AuthFrontendContribution {
    async onStart() {
        const user = await this.auth.getCurrentUser().catch(() => null);
        if (!user) {
            // Not authenticated — redirect back to R1 University login (preserve return)
            const next = encodeURIComponent('/studio');
            window.location.href = `/auth/login?next=${next}`;
            return;
        }
        console.info('[r1-auth] authenticated as', user.email);
    }
    registerCommands(registry) {
        registry.registerCommand(R1AuthCommands.SIGN_OUT, {
            execute: () => { window.location.href = '/auth/login'; }
        });
        registry.registerCommand(R1AuthCommands.OPEN_PROFILE, {
            execute: () => { window.open('/profile', '_blank'); }
        });
    }
    registerMenus(menus) {
        menus.registerMenuAction(browser_1.CommonMenus.FILE, {
            commandId: R1AuthCommands.OPEN_PROFILE.id,
            label: 'R1 Profile',
            order: 'z2'
        });
        menus.registerMenuAction(browser_1.CommonMenus.FILE, {
            commandId: R1AuthCommands.SIGN_OUT.id,
            label: 'Sign Out',
            order: 'z3'
        });
    }
};
exports.R1AuthFrontendContribution = R1AuthFrontendContribution;
__decorate([
    (0, inversify_1.inject)(r1_auth_protocol_1.R1AuthService),
    __metadata("design:type", typeof (_a = typeof r1_auth_protocol_1.R1AuthService !== "undefined" && r1_auth_protocol_1.R1AuthService) === "function" ? _a : Object)
], R1AuthFrontendContribution.prototype, "auth", void 0);
__decorate([
    (0, inversify_1.inject)(message_service_1.MessageService),
    __metadata("design:type", message_service_1.MessageService)
], R1AuthFrontendContribution.prototype, "messages", void 0);
exports.R1AuthFrontendContribution = R1AuthFrontendContribution = __decorate([
    (0, inversify_1.injectable)()
], R1AuthFrontendContribution);
//# sourceMappingURL=r1-auth-frontend-contribution.js.map