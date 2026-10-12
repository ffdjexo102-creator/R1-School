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
exports.R1AuthStatusContribution = void 0;
const inversify_1 = require("@theia/core/shared/inversify");
const browser_1 = require("@theia/core/lib/browser");
const r1_auth_protocol_1 = require("../common/r1-auth-protocol");
let R1AuthStatusContribution = class R1AuthStatusContribution {
    async onStart() {
        var _a, _b;
        const user = await this.auth.getCurrentUser().catch(() => null);
        if (!user)
            return;
        this.statusBar.setElement('r1-auth-status', {
            alignment: browser_1.StatusBarAlignment.RIGHT,
            priority: 100,
            text: `$(account) ${(_b = (_a = user.displayName) !== null && _a !== void 0 ? _a : user.email) !== null && _b !== void 0 ? _b : 'R1 User'}`,
            tooltip: 'R1 University account — click to open profile',
            command: 'r1.auth.openProfile'
        });
    }
};
exports.R1AuthStatusContribution = R1AuthStatusContribution;
__decorate([
    (0, inversify_1.inject)(r1_auth_protocol_1.R1AuthService),
    __metadata("design:type", typeof (_a = typeof r1_auth_protocol_1.R1AuthService !== "undefined" && r1_auth_protocol_1.R1AuthService) === "function" ? _a : Object)
], R1AuthStatusContribution.prototype, "auth", void 0);
__decorate([
    (0, inversify_1.inject)(browser_1.StatusBar),
    __metadata("design:type", Object)
], R1AuthStatusContribution.prototype, "statusBar", void 0);
exports.R1AuthStatusContribution = R1AuthStatusContribution = __decorate([
    (0, inversify_1.injectable)()
], R1AuthStatusContribution);
//# sourceMappingURL=r1-auth-status.js.map