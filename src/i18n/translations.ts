import type { RuleViolation } from '../types/plc';

export type Language = 'en' | 'fa';

export const LANGUAGE_STORAGE_KEY = 'simatic-lad-language';

export function isLanguage(val: unknown): val is Language {
  return val === 'en' || val === 'fa';
}

const en = {
  // First-run language gate & Splash
  'langSelect.heading': 'Choose Language · انتخاب زبان',
  'langSelect.subtitle': 'Select your preferred language · زبان برنامه را انتخاب کنید',
  'langSelect.english': 'English',
  'langSelect.englishHint': 'Left-to-Right (LTR)',
  'langSelect.persian': 'فارسی',
  'langSelect.persianHint': 'چیدمان راست‌به‌چپ (RTL)',

  'splash.subtitle': 'S7 Ladder Logic Simulator',
  'splash.skip': 'Tap anywhere to skip',
  'splash.ariaLabel': 'SIMATIC LAD Studio Mobile splash — tap or click anywhere to skip',

  // Permissions Gate
  'perm.title': 'App Permissions',
  'perm.intro':
    'To make sign-in, account verification, and project saving work smoothly, the app uses these permissions. You choose each one and can change them anytime in phone settings.',
  'perm.internet': 'Internet',
  'perm.internetDesc': 'Required for sign-in and account verification',
  'perm.offlineHint':
    'Server could not be reached. Check your mobile connection or VPN if needed, then try again.',
  'perm.recheck': 'Check connection again',
  'perm.notifications': 'Notifications',
  'perm.notificationsDesc': 'Account approval updates and app messages',
  'perm.allow': 'Allow',
  'perm.files': 'Files & Storage',
  'perm.filesDesc': 'Used for exporting and importing project JSON files',
  'perm.continue': 'Continue',
  'perm.footerNote':
    'Android grants internet access automatically; only server reachability is checked here.',
  'perm.status.granted': 'Allowed',
  'perm.status.offline': 'Unavailable',
  'perm.status.denied': 'Denied',
  'perm.status.checking': 'Checking…',
  'perm.status.prompt': 'Not chosen yet',

  // Login / Sign Up / Password Reset
  'auth.modeAria': 'Authentication mode',
  'auth.signIn': 'Sign In',
  'auth.loginMethod': 'Login method',
  'auth.emailCodeLogin': 'Email code',
  'auth.passwordLogin': 'Password',
  'auth.emailLabel': 'Email address',
  'auth.emailPlaceholder': 'name@example.com',
  'auth.emailInvalid': 'Please enter a valid email address.',
  'auth.emailCodeSent': 'A 6-digit code was sent to {email}. It is valid for 10 minutes.',
  'auth.emailCodeInvalid': 'That code is invalid or expired. Try again or request a new code.',
  'auth.emailCodeInvalidAttempts': 'That code is invalid or expired. {attempts} attempts remaining.',
  'auth.emailTooManyAttempts': 'Too many incorrect attempts. Please request a new code.',
  'auth.emailRateLimited': 'Please wait before requesting another code.',
  'auth.emailServerFail': 'Email delivery is unavailable right now. Please try again.',
  'auth.signUp': 'Sign Up',
  'auth.loginHeading': 'Login',
  'auth.registerHeading': 'Register',
  'auth.usernameLabel': 'Username',
  'auth.usernameOrGmailPlaceholder': 'Username or Gmail',
  'auth.passwordLabel': 'Password',
  'auth.passwordPlaceholder': 'Password',
  'auth.showPassword': 'Show password',
  'auth.hidePassword': 'Hide password',
  'auth.rememberMe': 'Remember me',
  'auth.forgotPassword': 'Forgot password?',
  'auth.requestResetTitle': 'Request password reset',
  'auth.backToLogin': 'Back to login',
  'auth.forgotHint':
    'Enter your username or Gmail. An admin will set a temporary password for your account.',
  'auth.forgotInputLabel': 'Username or Gmail',
  'auth.sendingRequest': 'Sending request…',
  'auth.sendRequestToAdmin': 'Send request to admin',
  'auth.forgotEmpty': 'Please enter your username or Gmail.',
  'auth.forgotTooLong': 'Username or Gmail must be 200 characters or fewer.',
  'auth.forgotSuccess': 'If the account exists, your request was sent to the admin',
  'auth.forgotInvalid': 'Please enter a valid username or Gmail.',
  'auth.forgotServerFail': 'Unable to send your request right now. Please try again.',
  'auth.forgotNetworkFail':
    'Unable to reach server. Please check your connection and try again.',
  'auth.signingIn': 'Signing in…',
  'auth.loginBtn': 'Login',
  'auth.noAccount': "Don't have an account?",
  'auth.registerLink': 'Register',
  'auth.haveAccount': 'Already have an account?',
  'auth.loginLink': 'Login',
  'auth.wrongCreds': 'Wrong username or password',
  'auth.errPendingApproval': 'Your registration is waiting for Navid’s approval.',
  'auth.errRejected': 'This registration was rejected.',
  'auth.errSuspended': 'This account is suspended.',
  'auth.errExpired': 'This account has expired. Ask Navid to renew it.',
  'auth.errSignInGeneric': 'Unable to sign in right now. Please try again.',
  'auth.fullNameLabel': 'Full Name',
  'auth.fullNamePlaceholder': 'Full name',
  'auth.signupUsernamePlaceholder': 'Username (for sign in, e.g. arminn)',
  'auth.signupUsernameHint':
    '3-20 characters, letters, numbers or underscore. If it is taken, choose another one.',
  'auth.phoneLabel': 'Mobile Number',
  'auth.phonePlaceholder': '09xxxxxxxxx',
  'auth.identifierPlaceholder': 'Mobile, username or Gmail',
  'auth.errPhoneFormat': 'Please enter a valid mobile number.',
  'auth.sendCodeBtn': 'Send Verification Code',
  'auth.sendingCode': 'Sending code…',
  'auth.otpTitle': 'Enter Verification Code',
  'auth.otpBody': 'A verification code was sent by SMS to {phone}. Enter the code below to create your account.',
  'auth.verifyAndCreateBtn': 'Verify and Create Account',
  'auth.resendCode': 'Resend code',
  'auth.resendIn': 'Resend in {seconds}s',
  'auth.changeNumber': 'Change number',
  'auth.errOtpFormat': 'Please enter the 6-digit code.',
  'auth.errSmsNeedsServer': 'SMS sign-up needs the server connection. Please check your internet connection and try again.',
  'auth.gmailLabel': 'Gmail Address',
  'auth.gmailPlaceholder': 'name@gmail.com',
  'auth.createPasswordPlaceholder': 'Create password',
  'auth.creatingAccount': 'Creating account…',
  'auth.createAccountBtn': 'Create Account',
  'auth.errFullName': 'Please enter your full name.',
  'auth.errUsernameFormat':
    'Please choose a username: 3-20 characters, letters, numbers or underscore.',
  'auth.errGmailFormat': 'Please enter a valid @gmail.com address.',
  'auth.errPasswordLength': 'Password must be at least 8 characters.',
  'auth.errSignupHttp': 'Registration failed (HTTP {status}). Please try again.',
  'auth.errSignupReach':
    'Could not reach registration server ({detail}). Please check your internet connection and try again.',
  'auth.networkOrCors': 'Network or CORS error',
  'auth.waitingTitle': 'Waiting for Approval',
  'auth.registrationReceived': 'Registration received',
  'auth.waitingBody':
    'Your registration for {gmail} ({fullName}) was sent to Navid. You can sign in after he approves it in the admin panel.',
  'auth.goToSignIn': 'Go to Sign In',
  'auth.verifyGmailTitle': 'Verify Gmail',
  'auth.verifyQueued': 'Verification code step queued',
  'auth.verifyBody': 'A verification code will be sent to {gmail} for {fullName}.',
  'auth.verifyPlaceholderNote':
    'Placeholder mode: pending sign-up and VIP status are stored locally only. Email sending and server-side approval will be connected later via the free API.',
  'auth.verificationCode': 'Verification Code',
  'auth.enterCodePlaceholder': 'Enter 6-digit code',
  'auth.verifyCodeBtn': 'Verify Code',
  'auth.newSignUpBtn': 'New Sign Up',
  'auth.verifyEnterPrompt': 'Enter the verification code when email delivery is active.',
  'auth.verifyLocalNotice':
    'Server-side code verification is not connected yet. Your registration details are saved locally; you can sign in under Sign In with your Gmail and password.',

  // Projects Screen
  'projects.openProfileAria': 'Open Profile',
  'projects.profileTitle': 'Profile',
  'projects.workspaceSubtitle': 'Workspace & Industrial Templates',
  'projects.vipActiveBadge': 'VIP Active',
  'projects.trialBadge': 'Trial ({days}d)',
  'projects.upgradeVipBtn': 'Upgrade to VIP',
  'projects.sectionEyebrow': 'Projects',
  'projects.heading': 'PLC Workspace Projects',
  'projects.subheading':
    'Create a new empty project or open a saved SIMATIC S7 ladder program in the editor.',
  'projects.newProject': 'New Project',
  'projects.savedHeading': 'Saved Projects',
  'projects.unlimitedCount': '{count} {unit} · Unlimited',
  'projects.freeCount': '{count} / {limit} free projects',
  'projects.unitOne': 'project',
  'projects.unitMany': 'projects',
  'projects.emptyTitle': 'No saved projects yet.',
  'projects.emptyHint':
    'Tap New Project to name and start a blank SIMATIC S7 ladder project.',
  'projects.emptyProjectMeta': 'Empty project · 0 networks',
  'projects.nw1Prefix': 'NW1: {title}',
  'projects.networkOne': 'network',
  'projects.networkMany': 'networks',
  'projects.savedLocally': 'Saved locally',
  'projects.deleteAria': 'Delete project {name}',
  'projects.deleteTitle': 'Delete {name}',
  'projects.delete': 'Delete',
  'projects.templatesHeading': 'Industrial Templates Library',
  'projects.vipUnlocked': 'VIP UNLOCKED',
  'projects.vipLocked': 'VIP LOCKED',
  'projects.useTemplate': 'Use',
  'projects.vipTag': 'VIP',
  'projects.newDialogSubtitle': 'Enter a name for the new empty project.',
  'projects.projectNameLabel': 'Project name',
  'projects.projectNamePlaceholder': 'e.g. Conveyor Control',
  'projects.errEmptyName': 'Please enter a project name.',
  'projects.cancel': 'Cancel',
  'projects.create': 'Create',
  'projects.deleteDialogTitle': 'Delete this project?',
  'projects.deleteDialogBody':
    'This removes the project from your saved projects list and local storage. Other saved projects stay untouched.',
  'projects.limitReasonCount':
    'Free accounts can save up to {limit} projects ({count}/{limit} used). Upgrade to VIP or start your 1-day trial (once per email) for unlimited projects.',
  'projects.limitReason':
    'Free accounts can save up to {limit} projects. Upgrade to VIP for unlimited projects.',
  'projects.templateLockReason':
    '"{name}" is a VIP industrial template. Upgrade to VIP or start your 1-day free trial (once per email) to open templates.',
  'projects.templateLockReasonShort':
    '"{name}" is a VIP industrial template. Upgrade to VIP or start your 1-day trial (once per email) to use templates.',
  'profile.themeTitle': 'App theme',
  'profile.themeHint': 'Switch the whole app between dark and light.',
  'profile.themeDark': 'Dark',
  'profile.themeLight': 'Light',
  'vip.esp32LockReason':
    'The ESP32 section is for VIP users only. Upgrade to VIP or start your 1-day free trial (once per email) to connect a real board and drive relays.',

  // Profile Screen
  'profile.back': 'Back',
  'profile.title': 'Profile',
  'profile.subtitle': 'Account, security & VIP access',
  'profile.statusAdmin': 'Admin',
  'profile.statusActive': 'Active',
  'profile.statusPending': 'Pending approval',
  'profile.statusSuspended': 'Suspended',
  'profile.statusRejected': 'Rejected',
  'profile.vipBadgeActive': 'VIP ACTIVE',
  'profile.vipBadgeTrial': 'TRIAL · {days}d left',
  'profile.vipBadgeFree': 'FREE',
  'profile.usernameLabel': 'Username',
  'profile.gmailLabel': 'Gmail',
  'profile.notSet': 'Not set',
  'profile.fullNameLabel': 'Full Name',
  'profile.vipStatusLabel': 'VIP Status',
  'profile.trialActiveDetail': '1-Day Trial Active (once per email) ({days} {unit} left)',
  'profile.dayOne': 'day',
  'profile.dayMany': 'days',
  'profile.freeTrialExpired': 'Free (Trial expired)',
  'profile.freePlan': 'Free',
  'profile.expiresEnd': 'Account validity ends {date}',
  'profile.vipActiveHeading': 'VIP Membership Active',
  'profile.vipRequestHeading': 'Buy / Request VIP',
  'profile.vipActiveDesc':
    'Unlimited projects, templates, PDF/PNG/STL/JSON exports, advanced simulation tools and Vara AI circuit building (permanent VIP only) are unlocked.',
  'profile.vipRequestDesc':
    'Request permanent VIP approval from an administrator or try VIP free for 1 day (once per email). Vara AI is permanent-VIP only and is not included in the trial.',
  'profile.vipActiveForUser': 'VIP ACTIVE on @{username}',
  'profile.vipTag': 'VIP',
  'profile.requestSentWaiting': 'Request sent, waiting for admin',
  'profile.requestedOn': 'Requested on {date}',
  'profile.sendingRequest': 'Sending request…',
  'profile.requestVipBtn': 'Request VIP',
  'profile.startTrial': 'Start 1-Day Free Trial (once per email)',
  'profile.viewBenefits': 'View VIP Benefits',
  'profile.telegramPrompt':
    'You can also message an admin directly on Telegram to activate VIP:',
  'profile.editAccountTitle': 'Edit Account',
  'profile.adminTag': 'ADMIN',
  'profile.localOnlyNote':
    'This session was signed in locally without a live server connection. Connect to the server and sign in online to request account changes or update your password.',
  'profile.latestRequestTitle': 'Latest Change Request',
  'profile.reqStatusPending': 'Pending approval',
  'profile.reqStatusApproved': 'Approved',
  'profile.reqStatusRejected': 'Rejected',
  'profile.reqStatusWithdrawn': 'Withdrawn',
  'profile.reqUsernamePrefix': 'Username:',
  'profile.reqGmailPrefix': 'Gmail:',
  'profile.none': 'none',
  'profile.submittedAt': 'Submitted {date}',
  'profile.withdrawnAt': 'Withdrawn {date}',
  'profile.decidedAt': 'Decided {date}',
  'profile.reasonPrefix': 'Reason: {reason}',
  'profile.withdrawing': 'Withdrawing…',
  'profile.withdrawBtn': 'Withdraw Request',
  'profile.requestChangeTitle': 'Request Username or Gmail Change',
  'profile.requestChangeNote':
    'All username and Gmail changes require admin approval in the Admin Panel and do not take effect immediately.',
  'profile.newUsernameLabel': 'New Username',
  'profile.newUsernamePlaceholder': '3-20 chars: a-z, 0-9, _',
  'profile.newUsernameHint':
    '3-20 characters: lowercase letters, numbers, or underscore.',
  'profile.newGmailLabel': 'New Gmail Address',
  'profile.newGmailPlaceholder': 'name@gmail.com',
  'profile.pendingWaitingBtn': 'Pending Request Waiting for Admin',
  'profile.submittingRequestBtn': 'Submitting Request…',
  'profile.submitChangeRequestBtn': 'Submit change request',
  'profile.changePasswordTitle': 'Change Password',
  'profile.currentPasswordPlaceholder': 'Current password',
  'profile.newPasswordLabel': 'New password',
  'profile.newPasswordPlaceholder': 'New password (min 8 characters)',
  'profile.confirmNewPasswordLabel': 'Repeat new password',
  'profile.confirmNewPasswordPlaceholder': 'Repeat the new password',
  'profile.showCurrentPwd': 'Show current password',
  'profile.hideCurrentPwd': 'Hide current password',
  'profile.showNewPwd': 'Show new password',
  'profile.showConfirmPwd': 'Show repeated new password',
  'profile.hideConfirmPwd': 'Hide repeated new password',
  'profile.hideNewPwd': 'Hide new password',
  'profile.updatingPassword': 'Updating Password…',
  'profile.updatePasswordBtn': 'Update Password',
  'profile.pwdEmailCodeHint': 'Signed in with an email code and have no password yet? Send a code to your email and set a password with it instead of the current password.',
  'profile.sendPwdCodeBtn': 'Send code to my email',
  'profile.sendingPwdCode': 'Sending code…',
  'profile.pwdCodeLabel': 'Email code',
  'profile.pwdCodePlaceholder': '6-digit code',
  'profile.pwdCodeSent': 'A 6-digit code was sent to your email. Enter it below with your new password.',
  'profile.errEnterPwdCode': 'Please enter the 6-digit code sent to your email, or enter your current password.',
  'profile.errSendPwdCode': 'Could not send the code. Please try again in a moment.',
  'update.androidTitle': 'Update available: version {version}',
  'update.androidDesc': 'A newer version of the app is ready. Download it and install it over this version; your projects stay.',
  'update.androidBtn': 'Update',
  'update.dismiss': 'Dismiss',
  'update.checking': 'Checking app version…',
  'update.requiredTitle': 'Update required',
  'update.requiredDesc':
    'Version {latest} is available and this version ({current}) can no longer be used. Update the app to continue; your projects and account stay.',
  'update.downloading': 'Downloading update… {percent}%',
  'update.downloadedPermission':
    'The update is downloaded. Allow this app to install updates, then return here; installation will continue.',
  'update.installerOpened':
    'The Android installer is open. Confirm the installation to finish updating.',
  'update.installBtn': 'Continue installation',
  'update.downloadFailed':
    'The update could not be downloaded or verified. Check your internet connection and try again.',
  'update.retryCheck': 'Check again',
  'update.directDownload': 'Direct download',
  'profile.languageTitle': 'Language / زبان',
  'profile.languageHint':
    'Switch interface language immediately. PLC mnemonics and ladder diagrams stay in standard English.',
  'profile.sessionTitle': 'Account Session',
  'profile.logout': 'Log out',
  'profile.errOfflineRequest': 'Connect to the online server to submit a change request.',
  'profile.errAlreadyPending':
    'You already have a pending change request. Withdraw it before submitting another.',
  'profile.errUsernameFormat':
    'Username must be 3-20 characters: lowercase letters, numbers, or underscore.',
  'profile.errGmailFormat': 'Please enter a valid @gmail.com address.',
  'profile.errNoDiff':
    'Please enter a new username or Gmail different from your current value.',
  'profile.errSubmitRequestHttp': 'Could not submit change request (HTTP {status}).',
  'profile.okRequestSubmitted':
    'Change request submitted. It will apply once approved in the Admin Panel.',
  'profile.errWithdrawHttp': 'Could not withdraw change request (HTTP {status}).',
  'profile.okWithdrawn': 'Pending change request withdrawn.',
  'profile.errOfflinePwd': 'Connect to the online server to change your password.',
  'profile.errEnterCurrentPwd': 'Please enter your current password.',
  'profile.errNewPwdLength': 'New password must be at least 8 characters.',
  'profile.errSamePwd': 'New password must be different from your current password.',
  'profile.errConfirmPwdMismatch': 'The repeated new password does not match the new password.',
  'profile.errUpdatePwdHttp': 'Could not update password (HTTP {status}).',
  'profile.okPwdUpdated': 'Password updated successfully.',
  'profile.errOfflineVip': 'Connect to the online server to send a VIP request to admin.',
  'profile.errVipHttp': 'Could not send VIP request (HTTP {status}).',
  'profile.errServerReach':
    'Could not reach server. Please check your connection and try again.',

  // Upgrade Screen
  'upgrade.modalTitle': 'SIMATIC LAD Studio VIP',
  'upgrade.closeAria': 'Close upgrade screen',
  'upgrade.close': 'Close',
  'upgrade.titleActive': 'VIP Account Active',
  'upgrade.titleTrial': '1-Day Free Trial Active (once per email)',
  'upgrade.titleExpired': 'Free Trial Expired — Upgrade to VIP',
  'upgrade.titleDefault': 'Upgrade to VIP',
  'upgrade.accountPrefix': 'Account:',
  'upgrade.unlimitedSuffix': ' · Unlimited VIP access',
  'upgrade.trialRemainingSuffix': ' · {days} {unit} remaining',
  'upgrade.freePlanSuffix': ' · Free plan (max 3 projects)',
  'upgrade.daysLeftBadge': '{days}d left',
  'upgrade.freeBadge': 'FREE',
  'upgrade.trialCtaTitle': 'Try VIP features free for 1 day (once per email, Vara AI excluded)',
  'upgrade.trialCtaDesc':
    'One-time 1-day trial (once per email) for this account. Unlocks templates, exports, advanced simulation, and unlimited projects. Vara AI stays locked during the trial; it is permanent-VIP only.',
  'upgrade.trialCtaBtn': 'Start 1-Day Free Trial (once per email)',
  'upgrade.trialActiveLabel': 'Trial active ·',
  'upgrade.trialEnds': 'Ends {date}',
  'upgrade.trialExpiredMsg':
    'Your one-time 1-day free trial (once per email) expired{onDate}. VIP features are locked until upgraded by admin.',
  'upgrade.trialExpiredOnDate': ' on {date}',
  'upgrade.zeroDaysLeft': '0 days left',
  'upgrade.benefitsHeader': 'VIP Benefits {state}',
  'upgrade.stateUnlocked': '(Unlocked)',
  'upgrade.stateLocked': '(Locked on Free Plan)',
  'upgrade.unlockedBadge': 'UNLOCKED',
  'upgrade.lockedBadge': 'LOCKED',
  'upgrade.permContactTitle': 'Permanent VIP Activation (Admin Approval)',
  'upgrade.permContactDesc':
    'VIP status is granted only by an administrator. Message Navid or Matin on Telegram to upgrade your account permanently.',
  'upgrade.benefit.templates.title': 'Industrial Templates Library',
  'upgrade.benefit.templates.desc':
    'Ready-made circuits: Direct motor seal-in, Star-delta starter, Forward-reverse motor, Conveyor with sensors, and Traffic light timer sequence.',
  'upgrade.benefit.json.title': 'JSON Project Export & Import',
  'upgrade.benefit.json.desc':
    'Back up complete ladder projects, symbols, and word registers as .json files and restore them anytime.',
  'upgrade.benefit.exports.title': 'PDF, PNG Image & STL Export',
  'upgrade.benefit.exports.desc':
    'Generate printable PDF reports, high-resolution ladder diagram PNG images, and view/copy STL code.',
  'upgrade.benefit.simulation.title': 'Advanced PLC Simulation',
  'upgrade.benefit.simulation.desc':
    'Step-by-step scan execution, simulation speed control (0.25x / 0.5x / 1x / 2x), and timestamped I/O history log during RUN.',
  'upgrade.benefit.projects.title': 'Unlimited Projects',
  'upgrade.benefit.projects.desc':
    'Free accounts can save up to 3 projects. VIP unlocks unlimited projects across your workspace.',

  // TopBar & BottomNav
  'topbar.backToProjects': 'Back to Projects',
  'topbar.projects': 'Projects',
  'topbar.run': 'RUN',
  'topbar.stop': 'STOP',
  'topbar.newNetwork': 'New Network',
  'topbar.undo': 'Undo',
  'topbar.undoTitle': 'Undo (Ctrl+Z)',
  'topbar.redo': 'Redo',
  'topbar.redoTitle': 'Redo (Ctrl+Y)',
  'nav.primaryAria': 'Primary navigation',
  'nav.instructions': 'Instructions',
  'nav.io': 'I/O',
  'nav.edit': 'Edit',
  'nav.hardware': 'ESP32',
  'nav.menu': 'Menu',
  'nav.ai': 'Vara AI',
  'nav.elementSelected': 'Element selected',

  // InstructionToolbar
  'inst.panelTitle': 'Instructions',
  'inst.expandAria': 'Expand Instructions panel',
  'inst.minimizeAria': 'Minimize Instructions panel',
  'inst.expand': 'Expand',
  'inst.minimize': 'Minimize',
  'inst.insertInto': 'Insert into:',
  'inst.itemsScroll': '{count} items · Scroll →',
  'inst.f9Hint': 'F9: move branch closing point one element right (select inside a branch first)',
  'inst.delete': 'Delete',
  'inst.deleteBranch': 'Delete Branch',
  'inst.cat.bit': 'Bit Logic',
  'inst.cat.timers': 'Timers',
  'inst.cat.counters': 'Counters',
  'inst.cat.compare': 'Compare',
  'inst.cat.math': 'Math & Conv',
  'inst.cat.move_jump': 'Move & Jump',

  // IORack
  'io.panelTitle': 'I/O Panel',
  'io.expandAria': 'Expand I/O panel',
  'io.minimizeAria': 'Minimize I/O panel',
  'io.extraCount': '+{count} extra',
  'io.tab.byte0': 'I0 / Q0',
  'io.tab.byte1': 'I1 / Q1',
  'io.tab.markers': 'M Bits',
  'io.tab.words': 'MW / TC',
  'io.add': 'Add',
  'io.latch': 'Latch',
  'io.push': 'Push',
  'io.addPlaceholder': 'I10.0, I1.5, Q1.2, M2.0',
  'io.customAria': 'Custom I/O bit address',
  'io.closeAddAria': 'Close Add address form',
  'io.removeAria': 'Remove {addr}',
  'io.errInvalidAddr': 'Enter a bit address like I10.0, I1.5, Q1.2, or M2.0 (bit 0–7).',
  'io.errAlreadyByte0': '{addr} is already on Byte 0.',
  'io.errAlreadyAdded': '{addr} is already added.',
  'io.addedMsg': 'Added {addr}',
  'io.addedHint': '{feedback} — tap it below or add another address.',
  'io.programCustomTitle': 'Program & Custom I/O ({count})',
  'io.extraCustomTitle': 'Extra & Custom I/O',
  'io.diByte': 'DI 8x24VDC · Byte {n}',
  'io.doByte': 'DO 8x24VDC · Byte {n}',
  'io.tapToggle': 'Tap to toggle',
  'io.tapHold': 'Tap to hold',
  'io.livePiq': 'Live PIQ',
  'io.stopZero': 'STOP (0)',
  'io.markersHeader': 'Memory Markers (M0.0 – M1.7) · BR={br}',
  'io.tapForce': 'Tap to force bit',
  'io.wordRegisters': 'Word Registers (MW / IW0)',
  'io.activeTimersCounters': 'Active Timers & Counters',
  'io.idleNoTC': 'Idle (no active T/C)',

  // EditDrawer
  'edit.panelTitle': 'Edit',
  'edit.expandAria': 'Expand Edit panel',
  'edit.minimizeAria': 'Minimize Edit panel',
  'edit.emptyBranchSummary': 'Empty Branch (Leg {leg})',
  'edit.branchClosing': 'Branch Closing',
  'edit.networkPropsSummary': 'NW {index} · {title}',
  'edit.propertiesWord': 'Properties',
  'edit.inspector': 'Inspector',
  'edit.tapElementHint': 'Tap any ladder element or network above to edit its properties.',
  'edit.branchClosingPoint': 'Branch Closing Point',
  'edit.networkSubtitle': 'Network {index} · {title}',
  'edit.backToPin': 'Back to {type} {addr} · {pin} Pin',
  'edit.pinRowBadge': 'Pin Row',
  'edit.addParallelLeg': 'Add Parallel Leg',
  'edit.deleteBranch': 'Delete Branch',
  'edit.deleteWholeBranch': 'Delete Whole Branch',
  'edit.emptyBranchTitle': 'Empty Parallel Branch (Leg {leg})',
  'edit.emptyBranchHelp':
    'An empty or unclosed branch does not energize anything. Pick an instruction to insert here, choose where this branch closes, or delete it.',
  'edit.chooseInstruction': 'Choose Instruction',
  'edit.mainTab': 'Main ({value})',
  'edit.edgeTab': 'Edge ({value})',
  'edit.pinTab': '{label} Pin ({count})',
  'edit.pinRowHeader': '{label} Pin Row ({desc})',
  'edit.emptyPinExpr': 'Empty (unconnected = 0)',
  'edit.pinInsertHelp':
    'Instructions toolbar and F8 OR Branch insert directly into this pin row.',
  'edit.f8OrBranch': 'F8 OR Branch',
  'edit.allInstructions': 'All Instructions',
  'edit.clearPin': 'Clear Pin',
  'edit.pinElementsHint':
    'Tap an element in {label} row to edit, or tap its Delete button:',
  'edit.deleteItemAria': 'Delete {label}',
  'edit.f8Branch': 'F8 Branch',
  'edit.addLeg': 'Add Leg',
  'edit.f9Extend': 'F9 Extend',
  'edit.moveLeftAria': 'Move element left',
  'edit.moveRightAria': 'Move element right',
  'edit.instructionType': 'Instruction Type',
  'edit.targetLabelName': 'Target Label Name',
  'edit.jumpDestLabel': 'Jump Destination Label',
  'edit.quickPickFor': 'Quick pick for {field}:',
  'edit.edgeMemoryBit': 'Edge Memory Bit',
  'edit.operandAddress': 'Operand Address',
  'edit.symbolLabel': 'Symbol ({addr})',
  'edit.symbolPlaceholder': 'e.g. MOTOR_1',
  'edit.timerValueLabel': 'Timer Value (TV / PT)',
  'edit.counterPresetLabel': 'Counter Preset (PV)',
  'edit.networkPropertiesTitle': 'Network {index} Properties',
  'edit.networkPropertiesHint':
    'Tap an element on the ladder to edit contacts, coils, timers, math, or flip-flops.',
  'edit.moveNetworkUpAria': 'Move network up',
  'edit.moveNetworkDownAria': 'Move network down',
  'edit.networkTitleLabel': 'Network Title',
  'edit.commentLabel': 'Comment',
  'edit.commentPlaceholder': 'Optional network documentation...',
  'edit.clearRung': 'Clear Rung',
  'edit.deleteNetwork': 'Delete Network',

  // BranchClosePicker
  'branchClose.mainRung': 'Main Rung',
  'branchClose.scopePin': '{type} {addr} · {pin} Pin',
  'branchClose.title': 'Close branch / Connect to…',
  'branchClose.closesBadge': 'Closes {label}',
  'branchClose.openBadge': 'Open (unclosed)',
  'branchClose.unclosedBadge': 'Unclosed',
  'branchClose.uncloseBtn': 'Unclose',
  'branchClose.uncloseBranchBtn': 'Unclose Branch',
  'branchClose.uncloseTooltip': 'Disconnect branch end (keep open)',
  'branchClose.currentlyClosedHelp':
    'Currently closes {label}. Tap any point below to move it.',
  'branchClose.currentlyOpenHelp':
    'Branch is open and does not energize anything until you connect it.',
  'branchClose.joined': 'Joined',
  'branchClose.closeHere': 'Close here',

  // LadderView
  'ladder.emptyTitle': 'Empty Project — 0 Networks',
  'ladder.emptySubtitle': 'Add your first ladder network to start building from scratch.',
  'ladder.newNetwork': 'New Network',
  'ladder.tapToInsert': 'Tap an instruction below to insert',
  'ladder.tapToAdd': 'Tap to add',
  'ladder.tapToAddTitle':
    'Tap to add an instruction or choose where to close this branch',
  'ladder.connect': 'Connect…',
  'ladder.openBranchTitle': 'Open branch — tap to choose where to connect / close',
  'ladder.closesChip': 'closes {label}',
  'ladder.openChip': 'open · Connect…',
  'ladder.joinDotTitle': 'Branch closes {label} — tap to change closing point',
  'ladder.chipTitleClosed': 'Closes {label} — tap to change closing point',
  'ladder.chipTitleOpen': 'Branch is open (unclosed) — tap to choose closing point',
  'ladder.rulesBadgeTitle':
    'Siemens LAD Rules: {errors} error(s), {warnings} warning(s), {infos} note(s)',
  'ladder.rulesBadgeAria':
    'Siemens Rules for NW {index}: {errors} errors, {warnings} warnings',
  'ladder.ok': 'OK',
  'ladder.delete': 'Delete',
  'ladder.deleteNetAria': 'Delete Network NW {index}',
  'ladder.minOneNetTitle': 'At least one network is required',
  'ladder.editPinTitle': 'Edit {label} pin row',
  'ladder.defaultNetTitle': 'Network {index}',

  // MenuDrawer
  'menu.title': 'Menu',
  'menu.expandAria': 'Expand Menu panel',
  'menu.minimizeAria': 'Minimize Menu panel',
  'menu.tab.ai': 'Vara AI',
  'menu.aiHint': 'Describe the circuit in Persian or English; AI builds it in the editor. Permanent VIP: 50/day, admins unlimited.',
  'menu.aiPlaceholder': 'e.g. Motor start/stop with seal-in and overload protection',
  'menu.aiBuild': 'Build circuit',
  'menu.aiBuilding': 'Building…',
  'menu.aiRemaining': 'Remaining today: {remaining} of {limit}',
  'menu.aiExample1': 'Motor start/stop with seal-in',
  'menu.aiExample2': 'Star-delta starter with 3 second timer',
  'menu.aiExample3': 'Traffic light with timers',
  'menu.aiNext': 'Next: constraints',
  'menu.aiBack': 'Back',
  'menu.aiFormTitle': 'Circuit constraints (only related items)',
  'menu.aiUse': 'Use',
  'menu.aiForbid': 'Do not use',
  'menu.aiMin': 'Min',
  'menu.aiMax': 'Max',
  'menu.aiNetworks': 'Networks',
  'menu.aiNetMinimum': 'Minimum possible',
  'menu.aiNetAny': 'No limit',
  'menu.aiWelcome': 'Hi! Tell me the PLC circuit you need. We can discuss the design first, I will ask what matters, then build it when you are ready. Discussion is free; building uses quota.',
  'menu.aiAskConstraints': 'Optional design choices (only if you want to set them):',
  'menu.aiDone': 'Version {version} is ready and loaded in the editor. Its explanation is below; ask me anything about this circuit here, or describe a fault and I will correct it.',
  'menu.aiOpenEditor': 'Open in editor',
  'menu.aiNewCircuit': 'New circuit',
  'menu.aiSend': 'Send',
  'menu.aiQuotaHint': 'Discussion/Q&A uses no build quota · Permanent VIP 50/day, admins unlimited',
  'menu.aiUnlimited': 'Admin: unlimited circuits',
  'menu.aiError': 'Something went wrong. Please try again.',
  'menu.aiNotCircuit': 'I am Vara AI and I only build PLC circuits. Describe the circuit you need, for example:',
  'menu.aiAmbiguous': 'I only build PLC circuits. Please describe your circuit more clearly: what should start, stop, or be controlled? For example:',
  'menu.aiLoginRequired': 'Sign in to your account and check your internet connection to use Vara AI.',
  'menu.aiBuildFailed': 'The circuit could not be built. Please try again.',
  'menu.aiOffline': 'No internet connection.',
  'menu.aiErrAuth': 'Sign in to use Vara AI.',
  'menu.aiErrSession': 'Your session has ended. Please sign in again.',
  'menu.aiErrPrompt': 'Describe the circuit briefly and clearly.',
  'menu.aiErrConstraints': 'These limits are not possible. Please adjust the minimum/maximum values and try again.',
  'menu.aiErrNotApproved': 'Your account is not active yet.',
  'menu.aiErrQuota': 'Today\'s Vara AI quota is finished. Please try again tomorrow.',
  'menu.aiErrInvalid': 'No valid circuit could be built with these limits. Change the minimum/maximum values and try again.',
  'menu.aiErrUnavailable': 'The free AI models are busy and did not answer; no circuit was built and your quota was refunded. Say build again in a few minutes.',
  'menu.aiErrImpossible': 'This circuit cannot be built with these limits. Remove the conflicting limit and try again.',
  'menu.aiNewChat': 'New chat',
  'menu.aiRevisionPlaceholder': 'Discuss this circuit, ask a question, or describe a fault/change…',
  'menu.aiDiscussPlaceholder': 'Discuss the design, answer my questions, or say build it…',
  'menu.aiShowOptions': 'Design options',
  'menu.aiReadyBuild': 'Design is ready — build it, or keep discussing.',
  'menu.aiThinking': 'Thinking…',
  'menu.aiRevisionDone': 'Corrected version {version} is ready and loaded in the editor. Its explanation is below; ask about it or report any remaining fault here.',
  'menu.aiVersion': 'Version {version}',
  'menu.aiVersions': 'Circuit versions',
  'menu.aiMemoryHint': 'This chat and its circuit versions stay saved on this device.',
  'menu.aiErrContext': 'The previous circuit is no longer valid. Please start a new chat.',
  'menu.aiStyle': 'Circuit style',
  'menu.aiStyleAuto': 'Auto',
  'menu.aiStyleClassic': 'Classic workshop',
  'menu.aiStyleSfc': 'Sequential (SFC)',
  'menu.aiFeedbackQ': 'Was this circuit correct?',
  'menu.aiCorrect': 'It was correct',
  'menu.aiWrong': 'It was wrong',
  'menu.aiReasonPlaceholder': 'What was wrong? (optional)',
  'menu.aiSubmitFeedback': 'Send feedback',
  'menu.aiFeedbackThanks': 'Thanks! This circuit is saved as verified, so next time it is served faster.',
  'menu.aiFeedbackWrongThanks': 'Thanks for telling me; it will be rebuilt next time. Describe the fault here and I will correct it.',
  'menu.tab.stl': 'STL View',
  'menu.tab.rules': 'Siemens Rules',
  'menu.tab.templates': 'Templates',
  'menu.tab.exports': 'Exports',
  'menu.tab.sim': 'Sim',
  'menu.tab.simFull': 'Advanced Sim',
  'menu.tab.presets': 'Examples',
  'menu.tab.symbols': 'Symbols',
  'menu.tab.plc': 'PLC',
  'menu.tab.upgrade': 'Upgrade to VIP',
  'menu.tab.contact': 'Contact Us',
  'menu.tab.admin': 'Admin Panel',
  'menu.vipShort': 'VIP',
  'menu.trialShort': 'Trial {days}d',
  'menu.lockedBadge': 'LOCKED',
  'menu.templatesTitle': 'Industrial Templates Library',
  'menu.templatesSubtitle':
    'Tap a ready-made industrial circuit to create a new project from it and open it immediately.',
  'menu.openTemplate': 'Open',
  'menu.exportsTitle': 'Project Exports — {name}',
  'menu.exportsSubtitle':
    'Export printable PDF documentation, high-resolution ladder PNG image, STL code, or JSON backup.',
  'menu.exportsGuideTitle': 'App Tutorials Guide',
  'menu.exportsGuideDesc': 'Open the step-by-step tutorials for using the app and its exports.',
  'menu.exportsSectionOb1': 'SIMATIC Manager (STEP 7)',
  'menu.exportsSectionJson': 'Project Backup (JSON)',
  'menu.exportsSectionOther': 'Documents, Image & STL',
  'menu.exportPdfTitle': 'Export as PDF',
  'menu.exportPdfDesc': 'Printable report with project name, networks & STL',
  'menu.exportPngTitle': 'Export Ladder Image (PNG)',
  'menu.exportPngDesc': 'Download rendered ladder schematic diagram',
  'menu.viewStlTitle': 'View / Copy STL Code',
  'menu.viewStlDesc': 'SIMATIC S7 Statement List (AWL) code',
  'menu.exportAwlTitle': 'SIMATIC Manager OB1 (.awl)',
  'menu.exportAwlDesc': 'Import via Sources → External Source → Compile in SIMATIC Manager',
  'menu.exportsSectionTia': 'TIA Portal',
  'menu.exportTiaTitle': 'TIA Portal OB1 (.awl)',
  'menu.exportTiaDesc':
    'Import via External source files → Add new external file → Generate blocks from source (S7-300/400/1500)',
  'menu.exportTiaChooseTitle': 'Export for TIA Portal',
  'menu.exportTiaChooseDesc': 'Tap to choose the format: Ladder, SCL or STL',
  'menu.tiaChooserTitle': 'TIA Portal export format',
  'menu.tiaChooserSubtitle': 'Which format do you want for TIA Portal?',
  'menu.exportTiaLadTitle': 'Ladder (.xml)',
  'menu.exportTiaLadDesc':
    'Program opens as LADDER in TIA Portal (SimaticML). Import needs an Openness import tool; dragging into the TIA window may not work.',
  'menu.exportTiaSclTitle': 'SCL (.scl) — S7-1200/1500',
  'menu.exportTiaSclDesc':
    'SCL external source: External source files → Add new external file → Generate blocks from source. Works on S7-1200 too.',
  'menu.tiaChooserCancel': 'Cancel',
  'menu.exportJsonTitle': 'Export JSON',
  'menu.exportJsonDesc': 'Full project snapshot & word values',
  'menu.importJsonTitle': 'Import JSON',
  'menu.importJsonDesc': 'Load a previously exported .json ladder project',
  'menu.exportsSectionSample': 'Training Sample File',
  'menu.exportSample74Title': 'Complete Sample — All 74 Pieces',
  'menu.exportSample74Desc':
    'Download the training JSON with all 74 pieces for testing, learning and giving to an AI',
  'menu.exportSample74Failed': 'The sample file could not be downloaded. Please try again.',
  'menu.invalidJson': 'Invalid project JSON file.',
  'menu.simTitle': 'Advanced PLC Simulation',
  'menu.simSubtitle':
    'Single-scan stepping, execution speed multiplier, and timestamped I/O state history.',
  'menu.stepScanTitle': 'Step-by-Step Scan',
  'menu.scansCount': 'Scans: {count}',
  'menu.stepScanBtn': 'Step (+1 Scan Cycle)',
  'menu.simSpeedTitle': 'Simulation Speed',
  'menu.ioHistoryTitle': 'I/O History Log ({count})',
  'menu.clear': 'Clear',
  'menu.ioHistoryLocked':
    'Locked on Free plan — upgrade to VIP or start your 1-day trial (once per email) to view I/O state changes with timestamps.',
  'menu.ioHistoryEmpty':
    'No I/O transitions recorded yet. Switch to RUN or press Step (+1 Scan) and toggle inputs to log timestamped I/Q changes.',
  'menu.stlHeader': 'SIMATIC S7 Statement List (STL / AWL)',
  'menu.vipRequired': 'VIP Required',
  'menu.copied': 'Copied',
  'menu.copyStl': 'Copy STL',
  'menu.stlLockedTitle': 'STL Code View & Copy Locked',
  'menu.stlLockedDesc':
    'Tap to open Upgrade to VIP or start your 1-day free trial (once per email) to inspect and copy full SIMATIC S7 STL/AWL code.',
  'menu.upgradeBtn': 'Upgrade',
  'menu.rulesHeader': 'Siemens SIMATIC S7 LAD Rule Check',
  'menu.errorsCount': '{count} {unit}',
  'menu.errorOne': 'Error',
  'menu.errorMany': 'Errors',
  'menu.warnCount': '{count} Warn',
  'menu.infoCount': '{count} Info',
  'menu.validLad': 'Valid LAD',
  'menu.sourcePrefix': 'Source: {source}',
  'menu.docsTitle': 'Siemens Documentation Basis:',
  'menu.docsLine1':
    '• TIA Portal Info System V21: Rules for LAD elements, branches & prohibited interconnections',
  'menu.docsLine2': '• SIMATIC S7-1200 System Manual Collection',
  'menu.docsLine3':
    '• Ladder Logic (LAD) for S7-300 and S7-400 Reference Manual (A5E00706949-01)',
  'menu.presetsIntro': 'Load an example SIMATIC S7 program (saved to Undo history):',
  'menu.symbolsIntro': 'PLC Tag / Symbol Table (shown below ladder contacts & on I/O rack):',
  'menu.tagPlaceholder': 'TAG',
  'menu.scanCycleLabel': 'PLC OB1 Scan Cycle',
  'menu.msUnit': '{ms} ms',
  'menu.canvasThemeLabel': 'Ladder Canvas Theme',
  'menu.themeDark': 'TIA Dark',
  'menu.themeLight': 'Light Paper',
  'menu.resetIoBtn': 'Reset I/O & Memory',
  'menu.contactTitle': 'Contact Us',
  'menu.contactSubtitle': 'Reach out on Telegram by tapping a contact below.',
  'menu.telegramLine': 'Telegram · {handle}',
  'menu.adminTitle': 'Admin Panel',
  'menu.adminDesc':
    'Approve and manage registered accounts — Navid & Matin only. Connected to the same server API for pending sign-ups, approvals, rejections, suspensions, VIP grants, password resets, and extensions.',
  'menu.adminOpenBtn': 'Open Admin Panel',

  // App toasts, banners, dialogs & VIP lock reasons
  'app.toastStop': 'PLC switched to STOP',
  'app.toastRun': 'PLC switched to RUN',
  'app.toastNewNet': 'Added new network',
  'app.toastF8OpenPin':
    'Open branch created in {pin} pin — choose closing point & instruction',
  'app.toastF8OpenMain':
    'Open branch created — choose where to close it & tap an instruction',
  'app.toastF9Extended': 'F9 branch extended right',
  'app.toastF9Hint': 'Select a contact inside a branch with a neighbor on the right',
  'app.toastEmptyLegAdded': 'Empty parallel branch added — tap an instruction',
  'app.toastBranchClosed': 'Branch closed {label}',
  'app.toastChosenPoint': 'chosen point',
  'app.toastBranchUnclosed': 'Branch unclosed (open)',
  'app.toastClearedPin': 'Cleared {pin} pin row',
  'app.toastElementDeleted': 'Element deleted',
  'app.toastEmptyBranchDeleted': 'Empty branch deleted',
  'app.toastBranchDeleted': 'Branch deleted',
  'app.toastRungCleared': 'Network rung cleared',
  'app.toastMinOneNetwork': 'At least one network is required',
  'app.toastNetworkDeleted': 'Network deleted and renumbered',
  'app.toastResetIo': 'I/O, memory, words, timers & counters reset',
  'app.toastAddedIo': 'Added {addr} to I/O rack',
  'app.toastRemovedIo': 'Removed {addr}',
  'app.toastLoadedPreset': 'Loaded: {name}',
  'app.toastExportedJson': 'Project exported as simatic-lad-project.json',
  'app.toastImportedJson': 'Project imported',
  'app.toastExportedPdf': 'PDF report downloaded',
  'app.toastExportedPng': 'Ladder schematic PNG downloaded',
  'app.toastExportedAwl': 'Downloaded {filename}',
  'app.toastExportedAwlStlWarn':
    'Warning: network(s) {list} may stay STL in SIMATIC Manager',
  'app.toastExportWeb': 'Downloading {filename} — check your browser downloads',
  'app.toastExportNativeShare':
    'Saved {filename} to {dir} — use the share sheet to save or send it',
  'app.toastExportNativeSavedOnly': 'Saved {filename} to {dir}',
  'app.toastExportAwlStlSuffix':
    ' · Note: network(s) {list} may stay STL in SIMATIC Manager',
  'app.toastExportWarnSuffix':
    ' · Warning: {count} note(s) in network(s) {list} — details are inside the file',
  'app.toastExportFailed': 'Could not save {filename}: {reason}',
  'app.exportDirDocuments': 'Documents',
  'app.exportDirCache': 'App Cache',
  'app.exportDirData': 'App Storage',
  'app.shareDialogTitle': 'Save or share {filename}',
  'app.toastF8Blocked': 'F8 branch blocked by Siemens LAD rules.',
  'app.toastInsertBlocked': 'Placement blocked by Siemens LAD rules.',
  'app.toastUpdateBlocked': 'Update blocked by Siemens LAD rules.',
  'app.vipStepReason': 'Step-by-step scan execution is a VIP simulation feature.',
  'app.vipSpeedReason': 'Simulation speed control (0.25x – 2x) is a VIP feature.',
  'app.vipHistoryReason': 'The I/O history log is a VIP simulation feature.',
  'app.vipHistoryRunReason':
    'Timestamped I/O history logging during RUN is a VIP feature.',
  'app.vipJsonReason': 'JSON Export & Import is a VIP feature.',
  'app.vipJsonImportReason': 'JSON project import is a VIP feature.',
  'app.vipPdfReason': 'Exporting printable PDF reports is a VIP feature.',
  'app.vipPngReason': 'Exporting ladder schematic PNG images is a VIP feature.',
  'app.vipStlReason': 'Viewing & copying STL code is a VIP feature.',
  'app.vipAwlReason': 'Exporting SIMATIC Manager OB1 (.awl) source is a VIP feature.',
  'app.vipTiaReason': 'Exporting TIA Portal OB1 (.awl) source is a VIP feature.',
  'app.vipTiaSclReason': 'Exporting TIA Portal SCL (.scl) source is a VIP feature.',
  'app.vipTiaLadReason': 'Exporting TIA Portal Ladder (.xml) is a VIP feature.',
  'app.exportOfflineVerify':
    'Could not verify VIP access — VIP exports need an internet connection. Check your connection and try again. Free features still work offline.',
  'app.trialOffline':
    'Starting the 1-day trial (once per email) needs an internet connection. Check your connection and try again.',
  'app.trialFailed': 'Could not start the trial right now. Please try again in a moment.',
  'app.dismissErrorAria': 'Dismiss error',
  'app.deleteNetTitle': 'Delete Network NW{index}?',
  'app.deleteNetBody':
    'This removes the entire network and renumbers the remaining networks in order. You can still Undo if needed.',
  'app.emptyBranchWord': 'Empty Branch',
  'app.branchLabel': 'Branch',
  'app.closesWord': 'closes {label}',
  'app.openWord': 'open',
  'app.pinSuffix': '{label} Pin',
  'app.cannotRunPrefix': 'Cannot run: {net} — {detail}{suffix}',
  'app.ruleLabel': 'Rule {num}',
  'app.moreErrors': ' (+{count} more {unit})',
  'app.moreErrorOne': 'error',
  'app.moreErrorMany': 'errors',
  'app.sourceRun': 'RUN',
  'app.sourceStep': 'STEP',
  'app.runBlockedHeaderTap': 'Cannot run — fix Siemens rule issues first',
  'app.runBlockedHeaderAutoStop': 'Simulation stopped — Siemens rule issue detected',
  'app.tapIssueHint': 'Tap an issue to jump to its network and view rule details',
  'app.severityError': 'Error',
  'app.severityWarning': 'Warning',
  'app.runBlockedAria': 'Run blocked ({count} issues) — tap for details',
  // Local Vara AI permanent-VIP / HMI keys (kept in the v1.5.1 merge)
  'vip.aiLockReason':
    'Vara AI is only for permanent VIP users. Free accounts and the 1-day trial cannot use it; upgrade to permanent VIP to build circuits with AI.',
  'upgrade.benefit.ai.title': 'Vara AI Circuit Builder (Permanent VIP)',
  'upgrade.benefit.ai.desc':
    'Describe a PLC circuit in Persian or English and Vara AI builds it in the editor: permanent VIP 50 circuits/day, admins unlimited. Free accounts and the 1-day trial cannot use Vara AI.',
  'menu.aiErrVipOnly': 'Vara AI is only for permanent VIP users. Free accounts and the 1-day trial cannot use it.',
  'menu.aiErrProviderBusy': 'The free AI models are busy and did not answer; no circuit was built and your quota was refunded. Say build again in a few minutes.',
  'menu.aiErrGate': 'I did not deliver the circuit because it failed the automatic test and did not satisfy one requirement. Your quota was refunded.',
  'menu.aiErrServer': 'The Vara server hit an internal error while building; no circuit was delivered and your quota was refunded. Try again.',
  'menu.aiErrNetwork': 'Your phone could not reach the Vara server. Check your internet/VPN and try again; this is not a circuit problem.',
  'menu.aiErrTimeout': 'The request took too long and timed out before a circuit arrived. Your quota is refunded if nothing was delivered; try again.',
  'menu.tab.hmi': 'HMI Panel',
  'app.vipHmiReason': 'The HMI operator panel is a VIP feature.',
  'menu.exportBlockWarn':
    'Warning: the exported file contains definitions of FC 105, FC 106, FC 22 and FB 41. Compiling it in a project that already has real Siemens blocks with these numbers will overwrite them. Check your project first.',
} as const;

export type TranslationKey = keyof typeof en;

const fa: Record<TranslationKey, string> = {
  // First-run language gate & Splash
  'langSelect.heading': 'انتخاب زبان · Choose Language',
  'langSelect.subtitle': 'زبان برنامه را انتخاب کنید · Select your preferred language',
  'langSelect.english': 'English',
  'langSelect.englishHint': 'چیدمان چپ‌به‌راست (LTR)',
  'langSelect.persian': 'فارسی',
  'langSelect.persianHint': 'چیدمان راست‌به‌چپ (RTL)',

  'splash.subtitle': 'شبیه‌ساز منطق نردبانی S7',
  'splash.skip': 'برای رد شدن هر جا را لمس کنید',
  'splash.ariaLabel': 'صفحه شروع SIMATIC LAD Studio Mobile — برای رد شدن لمس کنید',

  // Permissions Gate
  'perm.title': 'دسترسی‌های برنامه',
  'perm.intro':
    'برای اینکه ورود، تایید حساب و ذخیره پروژه به‌درستی کار کند، برنامه به این دسترسی‌ها نیاز دارد. انتخاب با شماست؛ هر کدام را که ندهید، بعداً از تنظیمات گوشی می‌توانید تغییر دهید.',
  'perm.internet': 'اینترنت',
  'perm.internetDesc': 'برای ورود و تایید حساب لازم است',
  'perm.offlineHint':
    'سرور در دسترس نیست. اینترنت گوشی را بررسی کنید و در صورت نیاز فیلترشکن را روشن کرده و دوباره بررسی کنید.',
  'perm.recheck': 'بررسی دوباره اتصال',
  'perm.notifications': 'اعلان‌ها',
  'perm.notificationsDesc': 'خبر تایید حساب و پیام‌های برنامه',
  'perm.allow': 'اجازه دادن',
  'perm.files': 'دسترسی به فایل‌ها',
  'perm.filesDesc': 'برای خروجی و ورودی JSON پروژه‌ها',
  'perm.continue': 'ادامه',
  'perm.footerNote': 'اینترنت در اندروید مجوز جداگانه ندارد؛ فقط اتصالش بررسی می‌شود.',
  'perm.status.granted': 'مجاز',
  'perm.status.offline': 'در دسترس نیست',
  'perm.status.denied': 'رد شد',
  'perm.status.checking': 'در حال بررسی…',
  'perm.status.prompt': 'هنوز انتخاب نشده',

  // Login / Sign Up / Password Reset
  'auth.modeAria': 'حالت ورود یا ثبت‌نام',
  'auth.signIn': 'ورود',
  'auth.loginMethod': 'روش ورود',
  'auth.emailCodeLogin': 'کد ایمیل',
  'auth.passwordLogin': 'رمز عبور',
  'auth.emailLabel': 'نشانی ایمیل',
  'auth.emailPlaceholder': 'name@example.com',
  'auth.emailInvalid': 'لطفاً یک نشانی ایمیل معتبر وارد کنید.',
  'auth.emailCodeSent': 'کد ۶ رقمی به {email} ارسال شد و ۱۰ دقیقه اعتبار دارد.',
  'auth.emailCodeInvalid': 'کد نامعتبر یا منقضی شده است. دوباره تلاش کنید یا کد تازه بگیرید.',
  'auth.emailCodeInvalidAttempts': 'کد نامعتبر یا منقضی شده است. {attempts} تلاش دیگر باقی مانده است.',
  'auth.emailTooManyAttempts': 'تلاش‌های نادرست زیاد شده است. کد تازه درخواست کنید.',
  'auth.emailRateLimited': 'برای درخواست کد تازه کمی صبر کنید.',
  'auth.emailServerFail': 'ارسال ایمیل فعلاً در دسترس نیست. دوباره تلاش کنید.',
  'auth.signUp': 'ثبت‌نام',
  'auth.loginHeading': 'ورود',
  'auth.registerHeading': 'ثبت‌نام',
  'auth.usernameLabel': 'نام کاربری',
  'auth.usernameOrGmailPlaceholder': 'نام کاربری یا جیمیل',
  'auth.passwordLabel': 'رمز عبور',
  'auth.passwordPlaceholder': 'رمز عبور',
  'auth.showPassword': 'نمایش رمز عبور',
  'auth.hidePassword': 'مخفی کردن رمز عبور',
  'auth.rememberMe': 'مرا به خاطر بسپار',
  'auth.forgotPassword': 'رمز را فراموش کرده‌اید؟',
  'auth.requestResetTitle': 'درخواست بازیابی رمز عبور',
  'auth.backToLogin': 'بازگشت به ورود',
  'auth.forgotHint':
    'نام کاربری یا جیمیل خود را وارد کنید. مدیر یک رمز موقت برای حساب شما تنظیم می‌کند.',
  'auth.forgotInputLabel': 'نام کاربری یا جیمیل',
  'auth.sendingRequest': 'در حال ارسال درخواست…',
  'auth.sendRequestToAdmin': 'ارسال درخواست به مدیر',
  'auth.forgotEmpty': 'لطفاً نام کاربری یا جیمیل خود را وارد کنید.',
  'auth.forgotTooLong': 'نام کاربری یا جیمیل نباید بیشتر از ۲۰۰ کاراکتر باشد.',
  'auth.forgotSuccess': 'در صورت وجود حساب، درخواست شما برای مدیر ارسال شد',
  'auth.forgotInvalid': 'لطفاً یک نام کاربری یا جیمیل معتبر وارد کنید.',
  'auth.forgotServerFail': 'در حال حاضر امکان ارسال درخواست نیست. دوباره تلاش کنید.',
  'auth.forgotNetworkFail': 'اتصال به سرور برقرار نشد. اینترنت خود را بررسی کنید و دوباره تلاش کنید.',
  'auth.signingIn': 'در حال ورود…',
  'auth.loginBtn': 'ورود',
  'auth.noAccount': 'حساب کاربری ندارید؟',
  'auth.registerLink': 'ثبت‌نام',
  'auth.haveAccount': 'قبلاً ثبت‌نام کرده‌اید؟',
  'auth.loginLink': 'ورود',
  'auth.wrongCreds': 'نام کاربری یا رمز عبور اشتباه است',
  'auth.errPendingApproval': 'ثبت‌نام شما در انتظار تایید نوید است.',
  'auth.errRejected': 'این ثبت‌نام رد شده است.',
  'auth.errSuspended': 'این حساب کاربری معلق شده است.',
  'auth.errExpired': 'مدت اعتبار این حساب به پایان رسیده است. از نوید بخواهید آن را تمدید کند.',
  'auth.errSignInGeneric': 'در حال حاضر امکان ورود نیست. لطفاً دوباره تلاش کنید.',
  'auth.fullNameLabel': 'نام و نام خانوادگی',
  'auth.fullNamePlaceholder': 'نام کامل',
  'auth.signupUsernamePlaceholder': 'نام کاربری (برای ورود، مثلاً arminn)',
  'auth.signupUsernameHint':
    '۳ تا ۲۰ کاراکتر: حروف کوچک انگلیسی، عدد یا زیرخط. اگر تکراری بود نام دیگری انتخاب کنید.',
  'auth.phoneLabel': 'شماره موبایل',
  'auth.phonePlaceholder': '09xxxxxxxxx',
  'auth.identifierPlaceholder': 'شماره موبایل، نام کاربری یا جیمیل',
  'auth.errPhoneFormat': 'لطفاً یک شماره موبایل معتبر وارد کنید.',
  'auth.sendCodeBtn': 'ارسال کد تأیید',
  'auth.sendingCode': 'در حال ارسال کد…',
  'auth.otpTitle': 'کد تأیید را وارد کنید',
  'auth.otpBody': 'کد تأیید به شماره {phone} پیامک شد. برای ساخت حساب، کد را در کادر زیر وارد کنید.',
  'auth.verifyAndCreateBtn': 'تأیید کد و ساخت حساب',
  'auth.resendCode': 'ارسال دوباره کد',
  'auth.resendIn': 'ارسال دوباره تا {seconds} ثانیه دیگر',
  'auth.changeNumber': 'تغییر شماره',
  'auth.errOtpFormat': 'لطفاً کد شش‌رقمی را وارد کنید.',
  'auth.errSmsNeedsServer': 'ثبت‌نام پیامکی به اتصال سرور نیاز دارد. اینترنت خود را بررسی کنید و دوباره تلاش کنید.',
  'auth.gmailLabel': 'نشانی جیمیل',
  'auth.gmailPlaceholder': 'name@gmail.com',
  'auth.createPasswordPlaceholder': 'رمز عبور بسازید',
  'auth.creatingAccount': 'در حال ساخت حساب…',
  'auth.createAccountBtn': 'ایجاد حساب',
  'auth.errFullName': 'لطفاً نام و نام خانوادگی خود را وارد کنید.',
  'auth.errUsernameFormat':
    'لطفاً یک نام کاربری انتخاب کنید: ۳ تا ۲۰ کاراکتر شامل حروف، عدد یا زیرخط.',
  'auth.errGmailFormat': 'لطفاً یک نشانی معتبر @gmail.com وارد کنید.',
  'auth.errPasswordLength': 'رمز عبور باید حداقل ۸ کاراکتر باشد.',
  'auth.errSignupHttp': 'ثبت‌نام ناموفق بود (HTTP {status}). لطفاً دوباره تلاش کنید.',
  'auth.errSignupReach':
    'امکان اتصال به سرور ثبت‌نام وجود ندارد ({detail}). اینترنت خود را بررسی کنید و دوباره تلاش کنید.',
  'auth.networkOrCors': 'خطای شبکه یا CORS',
  'auth.waitingTitle': 'در انتظار تایید',
  'auth.registrationReceived': 'ثبت‌نام دریافت شد',
  'auth.waitingBody':
    'درخواست ثبت‌نام برای {gmail} ({fullName}) برای نوید ارسال شد. پس از تایید او در پنل مدیریت می‌توانید وارد شوید.',
  'auth.goToSignIn': 'رفتن به صفحه ورود',
  'auth.verifyGmailTitle': 'تایید جیمیل',
  'auth.verifyQueued': 'مرحله کد تایید در صف است',
  'auth.verifyBody': 'یک کد تایید برای {fullName} به نشانی {gmail} ارسال خواهد شد.',
  'auth.verifyPlaceholderNote':
    'حالت آزمایشی: ثبت‌نام در انتظار و وضعیت VIP فقط به‌صورت محلی ذخیره می‌شود. ارسال ایمیل و تایید سروری بعداً متصل می‌شود.',
  'auth.verificationCode': 'کد تایید',
  'auth.enterCodePlaceholder': 'کد ۶ رقمی را وارد کنید',
  'auth.verifyCodeBtn': 'تایید کد',
  'auth.newSignUpBtn': 'ثبت‌نام جدید',
  'auth.verifyEnterPrompt': 'هنگام فعال بودن ارسال ایمیل، کد تایید را وارد کنید.',
  'auth.verifyLocalNotice':
    'تایید کد سمت سرور هنوز متصل نیست. مشخصات شما به‌صورت محلی ذخیره شده است و می‌توانید از بخش ورود با جیمیل و رمز عبور وارد شوید.',

  // Projects Screen
  'projects.openProfileAria': 'باز کردن پروفایل',
  'projects.profileTitle': 'پروفایل',
  'projects.workspaceSubtitle': 'فضای کاری و قالب‌های صنعتی',
  'projects.vipActiveBadge': 'VIP فعال',
  'projects.trialBadge': 'دوره آزمایشی ({days} روز)',
  'projects.upgradeVipBtn': 'ارتقا به VIP',
  'projects.sectionEyebrow': 'پروژه‌ها',
  'projects.heading': 'پروژه‌های فضای کاری PLC',
  'projects.subheading':
    'یک پروژه خالی جدید بسازید یا یکی از برنامه‌های نردبانی ذخیره‌شده SIMATIC S7 را در ویرایشگر باز کنید.',
  'projects.newProject': 'پروژه جدید',
  'projects.savedHeading': 'پروژه‌های ذخیره‌شده',
  'projects.unlimitedCount': '{count} {unit} · نامحدود',
  'projects.freeCount': '{count} از {limit} پروژه رایگان',
  'projects.unitOne': 'پروژه',
  'projects.unitMany': 'پروژه',
  'projects.emptyTitle': 'هنوز پروژه‌ای ذخیره نشده است.',
  'projects.emptyHint':
    'برای نام‌گذاری و شروع یک پروژه نردبانی خالی SIMATIC S7، روی «پروژه جدید» بزنید.',
  'projects.emptyProjectMeta': 'پروژه خالی · ۰ شبکه',
  'projects.nw1Prefix': 'NW1: {title}',
  'projects.networkOne': 'شبکه',
  'projects.networkMany': 'شبکه',
  'projects.savedLocally': 'ذخیره‌شده روی دستگاه',
  'projects.deleteAria': 'حذف پروژه {name}',
  'projects.deleteTitle': 'حذف {name}',
  'projects.delete': 'حذف',
  'projects.templatesHeading': 'کتابخانه قالب‌های صنعتی',
  'projects.vipUnlocked': 'VIP باز است',
  'projects.vipLocked': 'قفل VIP',
  'projects.useTemplate': 'استفاده',
  'projects.vipTag': 'VIP',
  'projects.newDialogSubtitle': 'یک نام برای پروژه خالی جدید وارد کنید.',
  'projects.projectNameLabel': 'نام پروژه',
  'projects.projectNamePlaceholder': 'مثلاً کنترل نوار نقاله',
  'projects.errEmptyName': 'لطفاً نام پروژه را وارد کنید.',
  'projects.cancel': 'انصراف',
  'projects.create': 'ایجاد',
  'projects.deleteDialogTitle': 'این پروژه حذف شود؟',
  'projects.deleteDialogBody':
    'این کار پروژه را از فهرست پروژه‌های ذخیره‌شده و حافظه دستگاه پاک می‌کند. سایر پروژه‌ها دست‌نخورده می‌مانند.',
  'projects.limitReasonCount':
    'حساب‌های رایگان تا {limit} پروژه می‌توانند ذخیره کنند ({count} از {limit} استفاده‌شده). برای پروژه‌های نامحدود به VIP ارتقا دهید یا دوره ۱ روزه (هر ایمیل یک بار) را فعال کنید.',
  'projects.limitReason':
    'حساب‌های رایگان حداکثر تا {limit} پروژه می‌توانند ذخیره کنند. برای پروژه‌های نامحدود به VIP ارتقا دهید.',
  'projects.templateLockReason':
    '«{name}» یک قالب صنعتی VIP است. برای باز کردن قالب‌ها به VIP ارتقا دهید یا دوره رایگان ۱ روزه (هر ایمیل یک بار) را شروع کنید.',
  'projects.templateLockReasonShort':
    '«{name}» یک قالب صنعتی VIP است. برای استفاده از قالب‌ها به VIP ارتقا دهید یا دوره ۱ روزه (هر ایمیل یک بار) را شروع کنید.',
  'profile.themeTitle': 'تم برنامه',
  'profile.themeHint': 'کل برنامه را بین حالت تاریک و روشن جابه‌جا کنید.',
  'profile.themeDark': 'تاریک',
  'profile.themeLight': 'روشن',
  'vip.esp32LockReason':
    'بخش ESP32 فقط برای کاربران VIP فعال است. برای اتصال برد واقعی و راه‌اندازی رله‌ها به VIP ارتقا دهید یا دوره رایگان ۱ روزه (هر ایمیل یک بار) را شروع کنید.',

  // Profile Screen
  'profile.back': 'بازگشت',
  'profile.title': 'پروفایل',
  'profile.subtitle': 'حساب کاربری، امنیت و دسترسی VIP',
  'profile.statusAdmin': 'مدیر',
  'profile.statusActive': 'فعال',
  'profile.statusPending': 'در انتظار تایید',
  'profile.statusSuspended': 'معلق',
  'profile.statusRejected': 'رد شده',
  'profile.vipBadgeActive': 'VIP فعال',
  'profile.vipBadgeTrial': 'آزمایشی · {days} روز مانده',
  'profile.vipBadgeFree': 'رایگان',
  'profile.usernameLabel': 'نام کاربری',
  'profile.gmailLabel': 'جیمیل',
  'profile.notSet': 'ثبت نشده',
  'profile.fullNameLabel': 'نام و نام خانوادگی',
  'profile.vipStatusLabel': 'وضعیت VIP',
  'profile.trialActiveDetail': 'دوره آزمایشی ۱ روزه (هر ایمیل یک بار) فعال ({days} {unit} باقی‌مانده)',
  'profile.dayOne': 'روز',
  'profile.dayMany': 'روز',
  'profile.freeTrialExpired': 'رایگان (دوره آزمایشی منقضی شده)',
  'profile.freePlan': 'رایگان',
  'profile.expiresEnd': 'پایان اعتبار حساب: {date}',
  'profile.vipActiveHeading': 'اشتراک VIP فعال است',
  'profile.vipRequestHeading': 'خرید / درخواست VIP',
  'profile.vipActiveDesc':
    'پروژه‌های نامحدود، قالب‌ها، خروجی PDF/PNG/STL/JSON، ابزارهای پیشرفته شبیه‌سازی و ساخت مدار با Vara AI (فقط VIP دائمی) باز هستند.',
  'profile.vipRequestDesc':
    'برای VIP دائمی از مدیر درخواست دهید یا به مدت ۱ روز رایگان (هر ایمیل یک بار) امتحان کنید. Vara AI فقط مخصوص VIP دائمی است و در دوره آزمایشی فعال نیست.',
  'profile.vipActiveForUser': 'VIP برای @{username} فعال است',
  'profile.vipTag': 'VIP',
  'profile.requestSentWaiting': 'درخواست ارسال شد، در انتظار تایید مدیر',
  'profile.requestedOn': 'زمان درخواست: {date}',
  'profile.sendingRequest': 'در حال ارسال درخواست…',
  'profile.requestVipBtn': 'درخواست VIP',
  'profile.startTrial': 'شروع دوره رایگان ۱ روزه (هر ایمیل یک بار)',
  'profile.viewBenefits': 'مشاهده امکانات VIP',
  'profile.telegramPrompt':
    'همچنین می‌توانید برای فعال‌سازی VIP مستقیماً در تلگرام به مدیر پیام دهید:',
  'profile.editAccountTitle': 'ویرایش حساب',
  'profile.adminTag': 'مدیر',
  'profile.localOnlyNote':
    'این نشست به‌صورت آفلاین و بدون اتصال به سرور باز شده است. برای درخواست تغییر مشخصات یا تغییر رمز عبور به‌صورت آنلاین وارد شوید.',
  'profile.latestRequestTitle': 'آخرین درخواست تغییر مشخصات',
  'profile.reqStatusPending': 'در انتظار تایید',
  'profile.reqStatusApproved': 'تایید شد',
  'profile.reqStatusRejected': 'رد شد',
  'profile.reqStatusWithdrawn': 'لغو شد',
  'profile.reqUsernamePrefix': 'نام کاربری:',
  'profile.reqGmailPrefix': 'جیمیل:',
  'profile.none': 'ندارد',
  'profile.submittedAt': 'ارسال‌شده در {date}',
  'profile.withdrawnAt': 'لغوشده در {date}',
  'profile.decidedAt': 'بررسی‌شده در {date}',
  'profile.reasonPrefix': 'دلیل: {reason}',
  'profile.withdrawing': 'در حال لغو…',
  'profile.withdrawBtn': 'لغو درخواست',
  'profile.requestChangeTitle': 'درخواست تغییر نام کاربری یا جیمیل',
  'profile.requestChangeNote':
    'تمام تغییرات نام کاربری و جیمیل نیازمند تایید مدیر در پنل مدیریت هستند و بلافاصله اعمال نمی‌شوند.',
  'profile.newUsernameLabel': 'نام کاربری جدید',
  'profile.newUsernamePlaceholder': '۳ تا ۲۰ کاراکتر: a-z، 0-9، _',
  'profile.newUsernameHint': '۳ تا ۲۰ کاراکتر: حروف کوچک انگلیسی، عدد یا زیرخط.',
  'profile.newGmailLabel': 'نشانی جیمیل جدید',
  'profile.newGmailPlaceholder': 'name@gmail.com',
  'profile.pendingWaitingBtn': 'درخواست در انتظار تایید مدیر',
  'profile.submittingRequestBtn': 'در حال ارسال درخواست…',
  'profile.submitChangeRequestBtn': 'ثبت درخواست تغییر',
  'profile.changePasswordTitle': 'تغییر رمز عبور',
  'profile.currentPasswordPlaceholder': 'رمز عبور فعلی',
  'profile.newPasswordLabel': 'رمز عبور جدید',
  'profile.newPasswordPlaceholder': 'رمز عبور جدید (حداقل ۸ کاراکتر)',
  'profile.confirmNewPasswordLabel': 'تکرار رمز عبور جدید',
  'profile.confirmNewPasswordPlaceholder': 'رمز عبور جدید را دوباره وارد کنید',
  'profile.showCurrentPwd': 'نمایش رمز فعلی',
  'profile.hideCurrentPwd': 'مخفی کردن رمز فعلی',
  'profile.showNewPwd': 'نمایش رمز جدید',
  'profile.hideNewPwd': 'مخفی کردن رمز جدید',
  'profile.showConfirmPwd': 'نمایش تکرار رمز جدید',
  'profile.hideConfirmPwd': 'مخفی کردن تکرار رمز جدید',
  'profile.updatingPassword': 'در حال به‌روزرسانی رمز…',
  'profile.updatePasswordBtn': 'تغییر رمز عبور',
  'profile.pwdEmailCodeHint': 'با کد ایمیل وارد شده‌اید و هنوز رمز ندارید؟ به ایمیلتان کد بفرستید و به جای رمز فعلی، با همان کد رمز بگذارید.',
  'profile.sendPwdCodeBtn': 'ارسال کد به ایمیلم',
  'profile.sendingPwdCode': 'در حال ارسال کد…',
  'profile.pwdCodeLabel': 'کد ایمیل',
  'profile.pwdCodePlaceholder': 'کد ۶ رقمی',
  'profile.pwdCodeSent': 'کد ۶ رقمی به ایمیلتان ارسال شد. آن را پایین همراه رمز جدید وارد کنید.',
  'profile.errEnterPwdCode': 'لطفاً کد ۶ رقمی ارسال‌شده به ایمیلتان را وارد کنید یا رمز فعلی را بزنید.',
  'profile.errSendPwdCode': 'ارسال کد انجام نشد. کمی بعد دوباره تلاش کنید.',
  'update.androidTitle': 'به‌روزرسانی آماده است: نسخه {version}',
  'update.androidDesc': 'نسخه تازه‌تری از برنامه آماده است. آن را دانلود و روی همین نسخه نصب کنید؛ پروژه‌هایتان می‌مانند.',
  'update.androidBtn': 'به‌روزرسانی',
  'update.dismiss': 'بستن',
  'update.checking': 'در حال بررسی نسخه برنامه…',
  'update.requiredTitle': 'به‌روزرسانی لازم است',
  'update.requiredDesc':
    'نسخه {latest} منتشر شده و این نسخه ({current}) دیگر قابل استفاده نیست. برای ادامه برنامه را به‌روزرسانی کنید؛ پروژه‌ها و حسابتان می‌مانند.',
  'update.downloading': 'در حال دانلود به‌روزرسانی… {percent}٪',
  'update.downloadedPermission':
    'به‌روزرسانی دانلود شد. اجازه نصب به‌روزرسانی را به این برنامه بدهید و به اینجا برگردید؛ نصب ادامه پیدا می‌کند.',
  'update.installerOpened':
    'نصب‌کننده اندروید باز شد. برای کامل‌شدن به‌روزرسانی، نصب را تأیید کنید.',
  'update.installBtn': 'ادامه نصب',
  'update.downloadFailed':
    'دانلود یا بررسی به‌روزرسانی انجام نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.',
  'update.retryCheck': 'بررسی دوباره',
  'update.directDownload': 'دانلود مستقیم',
  'profile.languageTitle': 'زبان برنامه / Language',
  'profile.languageHint':
    'زبان رابط کاربری بلافاصله تغییر می‌کند. دستورات زیمنس و نمای مدار نردبانی استاندارد انگلیسی می‌مانند.',
  'profile.sessionTitle': 'نشست کاربری',
  'profile.logout': 'خروج از حساب',
  'profile.errOfflineRequest': 'برای ثبت درخواست تغییر، به سرور آنلاین متصل شوید.',
  'profile.errAlreadyPending':
    'شما هم‌اکنون یک درخواست در انتظار دارید. پیش از ثبت درخواست جدید، آن را لغو کنید.',
  'profile.errUsernameFormat':
    'نام کاربری باید ۳ تا ۲۰ کاراکتر شامل حروف کوچک، عدد یا زیرخط باشد.',
  'profile.errGmailFormat': 'لطفاً یک نشانی معتبر @gmail.com وارد کنید.',
  'profile.errNoDiff':
    'لطفاً نام کاربری یا جیمیل جدیدی متفاوت با مقدار فعلی وارد کنید.',
  'profile.errSubmitRequestHttp': 'ثبت درخواست تغییر انجام نشد (HTTP {status}).',
  'profile.okRequestSubmitted':
    'درخواست تغییر ثبت شد و پس از تایید در پنل مدیریت اعمال می‌شود.',
  'profile.errWithdrawHttp': 'لغو درخواست انجام نشد (HTTP {status}).',
  'profile.okWithdrawn': 'درخواست در انتظار لغو شد.',
  'profile.errOfflinePwd': 'برای تغییر رمز عبور به سرور آنلاین متصل شوید.',
  'profile.errEnterCurrentPwd': 'لطفاً رمز عبور فعلی را وارد کنید.',
  'profile.errNewPwdLength': 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.',
  'profile.errSamePwd': 'رمز عبور جدید باید با رمز فعلی متفاوت باشد.',
  'profile.errConfirmPwdMismatch': 'تکرار رمز عبور جدید با رمز عبور جدید یکسان نیست.',
  'profile.errUpdatePwdHttp': 'تغییر رمز عبور انجام نشد (HTTP {status}).',
  'profile.okPwdUpdated': 'رمز عبور با موفقیت تغییر یافت.',
  'profile.errOfflineVip': 'برای ارسال درخواست VIP به مدیر، به سرور آنلاین متصل شوید.',
  'profile.errVipHttp': 'ارسال درخواست VIP انجام نشد (HTTP {status}).',
  'profile.errServerReach': 'اتصال به سرور برقرار نشد. اینترنت خود را بررسی کنید و دوباره تلاش کنید.',

  // Upgrade Screen
  'upgrade.modalTitle': 'نسخه ویژه SIMATIC LAD Studio',
  'upgrade.closeAria': 'بستن صفحه ارتقا',
  'upgrade.close': 'بستن',
  'upgrade.titleActive': 'حساب VIP فعال است',
  'upgrade.titleTrial': 'دوره رایگان ۱ روزه (هر ایمیل یک بار) فعال است',
  'upgrade.titleExpired': 'دوره آزمایشی پایان یافت — ارتقا به VIP',
  'upgrade.titleDefault': 'ارتقا به VIP',
  'upgrade.accountPrefix': 'حساب:',
  'upgrade.unlimitedSuffix': ' · دسترسی نامحدود VIP',
  'upgrade.trialRemainingSuffix': ' · {days} {unit} باقی‌مانده',
  'upgrade.freePlanSuffix': ' · طرح رایگان (حداکثر ۳ پروژه)',
  'upgrade.daysLeftBadge': '{days} روز مانده',
  'upgrade.freeBadge': 'رایگان',
  'upgrade.trialCtaTitle': 'امکانات VIP را ۱ روز رایگان (هر ایمیل یک بار) امتحان کنید (بدون Vara AI)',
  'upgrade.trialCtaDesc':
    'دوره آزمایشی یک‌باره ۱ روزه (هر ایمیل یک بار) برای این حساب؛ قالب‌های صنعتی، خروجی‌ها، شبیه‌سازی پیشرفته و پروژه‌های نامحدود را باز می‌کند. Vara AI در دوره آزمایشی قفل می‌ماند و فقط مخصوص VIP دائمی است.',
  'upgrade.trialCtaBtn': 'شروع دوره رایگان ۱ روزه (هر ایمیل یک بار)',
  'upgrade.trialActiveLabel': 'دوره آزمایشی فعال ·',
  'upgrade.trialEnds': 'پایان: {date}',
  'upgrade.trialExpiredMsg':
    'دوره آزمایشی ۱ روزه (هر ایمیل یک بار) شما{onDate} به پایان رسید. امکانات VIP تا زمان ارتقا توسط مدیر قفل هستند.',
  'upgrade.trialExpiredOnDate': ' در تاریخ {date}',
  'upgrade.zeroDaysLeft': '۰ روز باقی‌مانده',
  'upgrade.benefitsHeader': 'امکانات VIP {state}',
  'upgrade.stateUnlocked': '(باز)',
  'upgrade.stateLocked': '(قفل در طرح رایگان)',
  'upgrade.unlockedBadge': 'باز',
  'upgrade.lockedBadge': 'قفل',
  'upgrade.permContactTitle': 'فعال‌سازی دائمی VIP (تایید مدیر)',
  'upgrade.permContactDesc':
    'وضعیت VIP فقط توسط مدیر فعال می‌شود. برای فعال‌سازی دائمی در تلگرام به نوید یا متین پیام دهید.',
  'upgrade.benefit.templates.title': 'کتابخانه قالب‌های صنعتی',
  'upgrade.benefit.templates.desc':
    'مدارهای آماده: راه‌اندازی مستقیم موتور با خودنگهدار، ستاره-مثلث، چپ‌گرد و راست‌گرد، نوار نقاله با سنسور و چراغ راهنمایی.',
  'upgrade.benefit.json.title': 'خروجی و ورودی JSON پروژه',
  'upgrade.benefit.json.desc':
    'از کل پروژه‌های نردبانی، جدول سمبل‌ها و رجیسترهای Word فایل پشتیبان .json بگیرید و هر زمان بازیابی کنید.',
  'upgrade.benefit.exports.title': 'خروجی PDF، تصویر PNG و کد STL',
  'upgrade.benefit.exports.desc':
    'تولید گزارش چاپی PDF، تصویر باکیفیت مدار نردبانی PNG و مشاهده یا کپی کد STL.',
  'upgrade.benefit.simulation.title': 'شبیه‌سازی پیشرفته PLC',
  'upgrade.benefit.simulation.desc':
    'اجرای گام‌به‌گام چرخه اسکن، کنترل سرعت شبیه‌سازی (0.25x / 0.5x / 1x / 2x) و تاریخچه زمان‌بندی‌شده I/O در حالت شروع.',
  'upgrade.benefit.projects.title': 'پروژه‌های نامحدود',
  'upgrade.benefit.projects.desc':
    'حساب‌های رایگان تا ۳ پروژه ذخیره می‌کنند. VIP محدودیت تعداد پروژه را برمی‌دارد.',

  // TopBar & BottomNav
  'topbar.backToProjects': 'بازگشت به پروژه‌ها',
  'topbar.projects': 'پروژه‌ها',
  'topbar.run': 'شروع',
  'topbar.stop': 'توقف',
  'topbar.newNetwork': 'شبکه جدید',
  'topbar.undo': 'بازگردانی',
  'topbar.undoTitle': 'بازگردانی (Ctrl+Z)',
  'topbar.redo': 'انجام مجدد',
  'topbar.redoTitle': 'انجام مجدد (Ctrl+Y)',
  'nav.primaryAria': 'ناوبری اصلی',
  'nav.instructions': 'دستورات',
  'nav.io': 'I/O',
  'nav.edit': 'ویرایش',
  'nav.hardware': 'ESP32',
  'nav.menu': 'منو',
  'nav.ai': 'هوش مصنوعی',
  'nav.elementSelected': 'المان انتخاب شد',

  // InstructionToolbar
  'inst.panelTitle': 'دستورات',
  'inst.expandAria': 'باز کردن پنل دستورات',
  'inst.minimizeAria': 'بستن پنل دستورات',
  'inst.expand': 'باز کردن',
  'inst.minimize': 'جمع کردن',
  'inst.insertInto': 'درج در:',
  'inst.itemsScroll': '{count} مورد · پیمایش ←',
  'inst.f9Hint': 'F9: نقطه بسته‌شدن شاخه را یک المان به راست ببر (اول داخل شاخه را انتخاب کن)',
  'inst.delete': 'حذف',
  'inst.deleteBranch': 'حذف شاخه',
  'inst.cat.bit': 'منطق بیتی',
  'inst.cat.timers': 'تایمرها',
  'inst.cat.counters': 'شمارنده‌ها',
  'inst.cat.compare': 'مقایسه',
  'inst.cat.math': 'ریاضی و تبدیل',
  'inst.cat.move_jump': 'انتقال و پرش',

  // IORack
  'io.panelTitle': 'پنل I/O',
  'io.expandAria': 'باز کردن پنل I/O',
  'io.minimizeAria': 'جمع کردن پنل I/O',
  'io.extraCount': '+{count} اضافه',
  'io.tab.byte0': 'I0 / Q0',
  'io.tab.byte1': 'I1 / Q1',
  'io.tab.markers': 'بیت‌های M',
  'io.tab.words': 'MW / TC',
  'io.add': 'افزودن',
  'io.latch': 'دائمی',
  'io.push': 'لحظه‌ای',
  'io.addPlaceholder': 'I10.0, I1.5, Q1.2, M2.0',
  'io.customAria': 'نشانی بیت I/O دلخواه',
  'io.closeAddAria': 'بستن فرم افزودن نشانی',
  'io.removeAria': 'حذف {addr}',
  'io.errInvalidAddr': 'یک نشانی بیت مانند I10.0، I1.5، Q1.2 یا M2.0 (بیت ۰ تا ۷) وارد کنید.',
  'io.errAlreadyByte0': '{addr} در بایت ۰ موجود است.',
  'io.errAlreadyAdded': '{addr} قبلاً اضافه شده است.',
  'io.addedMsg': '{addr} اضافه شد',
  'io.addedHint': '{feedback} — زیر این بخش لمس کنید یا نشانی دیگری بیفزایید.',
  'io.programCustomTitle': 'I/O برنامه و سفارشی ({count})',
  'io.extraCustomTitle': 'I/Q اضافی و سفارشی',
  'io.diByte': 'DI 8x24VDC · بایت {n}',
  'io.doByte': 'DO 8x24VDC · بایت {n}',
  'io.tapToggle': 'لمس برای تغییر وضعیت',
  'io.tapHold': 'نگه‌داشتن برای فعال‌سازی',
  'io.livePiq': 'خروجی زنده PIQ',
  'io.stopZero': 'توقف (0)',
  'io.markersHeader': 'حافظه‌های میانی (M0.0 – M1.7) · BR={br}',
  'io.tapForce': 'لمس برای تغییر بیت',
  'io.wordRegisters': 'رجیسترهای Word (MW / IW0)',
  'io.activeTimersCounters': 'تایمرها و شمارنده‌های فعال',
  'io.idleNoTC': 'آزاد (بدون T/C فعال)',

  // EditDrawer
  'edit.panelTitle': 'ویرایش',
  'edit.expandAria': 'باز کردن پنل ویرایش',
  'edit.minimizeAria': 'جمع کردن پنل ویرایش',
  'edit.emptyBranchSummary': 'شاخه خالی (مسیر {leg})',
  'edit.branchClosing': 'نقطه بستن شاخه',
  'edit.networkPropsSummary': 'NW {index} · {title}',
  'edit.propertiesWord': 'تنظیمات',
  'edit.inspector': 'بازرس',
  'edit.tapElementHint': 'روی یکی از المان‌های مدار یا شبکه بالا بزنید تا ویرایش شود.',
  'edit.branchClosingPoint': 'نقطه بستن شاخه',
  'edit.networkSubtitle': 'شبکه {index} · {title}',
  'edit.backToPin': 'بازگشت به پایه {pin} از {type} {addr}',
  'edit.pinRowBadge': 'ردیف پایه',
  'edit.addParallelLeg': 'افزودن مسیر موازی',
  'edit.deleteBranch': 'حذف شاخه',
  'edit.deleteWholeBranch': 'حذف کل شاخه',
  'edit.emptyBranchTitle': 'شاخه موازی خالی (مسیر {leg})',
  'edit.emptyBranchHelp':
    'شاخه خالی یا باز هیچ خروجی را فعال نمی‌کند. یک دستور اضافه کنید، محل بستن شاخه را انتخاب کنید یا آن را حذف کنید.',
  'edit.chooseInstruction': 'انتخاب دستور',
  'edit.mainTab': 'اصلی ({value})',
  'edit.edgeTab': 'لبه ({value})',
  'edit.pinTab': 'پایه {label} ({count})',
  'edit.pinRowHeader': 'ردیف پایه {label} ({desc})',
  'edit.emptyPinExpr': 'خالی (متصل نیست = 0)',
  'edit.pinInsertHelp':
    'نوار دستورات و دکمه شاخه موازی F8 مستقیماً در همین ردیف پایه درج می‌شوند.',
  'edit.f8OrBranch': 'شاخه موازی F8',
  'edit.allInstructions': 'همه دستورات',
  'edit.clearPin': 'پاک کردن پایه',
  'edit.pinElementsHint':
    'روی هر المان ردیف {label} برای ویرایش یا دکمه حذف آن بزنید:',
  'edit.deleteItemAria': 'حذف {label}',
  'edit.f8Branch': 'شاخه F8',
  'edit.addLeg': 'افزودن مسیر',
  'edit.f9Extend': 'گسترش F9',
  'edit.moveLeftAria': 'انتقال المان به چپ روی ریل',
  'edit.moveRightAria': 'انتقال المان به راست روی ریل',
  'edit.instructionType': 'نوع دستور',
  'edit.targetLabelName': 'نام برچسب هدف',
  'edit.jumpDestLabel': 'برچسب مقصد پرش',
  'edit.quickPickFor': 'انتخاب سریع برای {field}:',
  'edit.edgeMemoryBit': 'بیت حافظه لبه',
  'edit.operandAddress': 'نشانی عملوند',
  'edit.symbolLabel': 'سمبل ({addr})',
  'edit.symbolPlaceholder': 'مثلاً MOTOR_1',
  'edit.timerValueLabel': 'زمان تایمر (TV / PT)',
  'edit.counterPresetLabel': 'مقدار پیش‌تنظیم شمارنده (PV)',
  'edit.networkPropertiesTitle': 'تنظیمات شبکه {index}',
  'edit.networkPropertiesHint':
    'برای ویرایش کنتاکت‌ها، بوبین‌ها، تایمرها، بلوک‌های ریاضی یا فلیپ‌فلاپ روی المان مدار بزنید.',
  'edit.moveNetworkUpAria': 'انتقال شبکه به بالا',
  'edit.moveNetworkDownAria': 'انتقال شبکه به پایین',
  'edit.networkTitleLabel': 'عنوان شبکه',
  'edit.commentLabel': 'توضیحات',
  'edit.commentPlaceholder': 'توضیحات اختیاری شبکه...',
  'edit.clearRung': 'پاک کردن ریل',
  'edit.deleteNetwork': 'حذف شبکه',

  // BranchClosePicker
  'branchClose.mainRung': 'ریل اصلی',
  'branchClose.scopePin': '{type} {addr} · پایه {pin}',
  'branchClose.title': 'بستن شاخه / اتصال به…',
  'branchClose.closesBadge': 'بستن: {label}',
  'branchClose.openBadge': 'باز (متصل نشده)',
  'branchClose.unclosedBadge': 'باز',
  'branchClose.uncloseBtn': 'باز کردن اتصال',
  'branchClose.uncloseBranchBtn': 'باز کردن انتهای شاخه',
  'branchClose.uncloseTooltip': 'قطع اتصال انتهای شاخه (باز بماند)',
  'branchClose.currentlyClosedHelp':
    'هم‌اکنون در {label} بسته می‌شود. برای جابه‌جایی نقطه اتصال یکی از گزینه‌ها را لمس کنید.',
  'branchClose.currentlyOpenHelp':
    'شاخه باز است و تا زمانی که آن را نبندید برقی عبور نمی‌دهد.',
  'branchClose.joined': 'متصل',
  'branchClose.closeHere': 'بستن اینجا',

  // LadderView
  'ladder.emptyTitle': 'پروژه خالی — ۰ شبکه',
  'ladder.emptySubtitle': 'برای شروع طراحی مدار، اولین شبکه نردبانی را اضافه کنید.',
  'ladder.newNetwork': 'شبکه جدید',
  'ladder.tapToInsert': 'برای درج، یک دستور از پایین انتخاب کنید',
  'ladder.tapToAdd': 'لمس برای افزودن',
  'ladder.tapToAddTitle': 'برای افزودن دستور یا انتخاب نقطه بستن شاخه لمس کنید',
  'ladder.connect': 'اتصال…',
  'ladder.openBranchTitle': 'شاخه باز — برای انتخاب نقطه اتصال لمس کنید',
  'ladder.closesChip': 'اتصال به {label}',
  'ladder.openChip': 'باز · اتصال…',
  'ladder.joinDotTitle': 'اتصال شاخه در {label} — برای تغییر نقطه بستن لمس کنید',
  'ladder.chipTitleClosed': 'اتصال در {label} — برای تغییر نقطه بستن لمس کنید',
  'ladder.chipTitleOpen': 'شاخه باز است — برای انتخاب نقطه بستن لمس کنید',
  'ladder.rulesBadgeTitle':
    'قوانین زیمنس LAD: {errors} خطا، {warnings} هشدار، {infos} نکته',
  'ladder.rulesBadgeAria': 'قوانین زیمنس برای NW {index}: {errors} خطا، {warnings} هشدار',
  'ladder.ok': 'معتبر',
  'ladder.delete': 'حذف',
  'ladder.deleteNetAria': 'حذف شبکه NW {index}',
  'ladder.minOneNetTitle': 'حداقل یک شبکه لازم است',
  'ladder.editPinTitle': 'ویرایش ردیف پایه {label}',
  'ladder.defaultNetTitle': 'شبکه {index}',

  // MenuDrawer
  'menu.title': 'منو',
  'menu.expandAria': 'باز کردن پنل منو',
  'menu.minimizeAria': 'جمع کردن پنل منو',
  'menu.tab.ai': 'Vara AI — هوش مصنوعی',
  'menu.aiHint': 'مدار را فارسی یا انگلیسی توضیح بده؛ هوش مصنوعی داخل ویرایشگر می‌سازدش. VIP دائمی روزی ۵۰ مدار و مدیرها نامحدود.',
  'menu.aiPlaceholder': 'مثلاً: مدار استارت و استاپ موتور با خودنگهدار و حفاظت اضافه‌بار',
  'menu.aiBuild': 'ساخت مدار',
  'menu.aiBuilding': 'در حال ساخت…',
  'menu.aiRemaining': 'باقی‌مانده امروز: {remaining} از {limit}',
  'menu.aiExample1': 'استارت و استاپ موتور با خودنگهدار',
  'menu.aiExample2': 'ستاره‌مثلث با تایمر ۳ ثانیه',
  'menu.aiExample3': 'چراغ راهنمایی با تایمر',
  'menu.aiNext': 'ادامه: محدودیت‌ها',
  'menu.aiBack': 'برگشت',
  'menu.aiFormTitle': 'محدودیت‌های مدار (فقط موارد مرتبط)',
  'menu.aiUse': 'استفاده شود',
  'menu.aiForbid': 'استفاده نشود',
  'menu.aiMin': 'حداقل',
  'menu.aiMax': 'حداکثر',
  'menu.aiNetworks': 'شبکه‌ها',
  'menu.aiNetMinimum': 'حداقل ممکن',
  'menu.aiNetAny': 'محدودیت ندارد',
  'menu.aiWelcome': 'سلام! مداری را که می‌خواهی بگو؛ اول درباره طراحی‌اش حرف می‌زنیم و سؤال‌های مهم را می‌پرسم، وقتی آماده بودی می‌سازمش. گفت‌وگو رایگان است؛ ساخت سهمیه دارد.',
  'menu.aiAskConstraints': 'انتخاب‌های طراحی (اختیاری، فقط اگر می‌خواهی مشخص کنی):',
  'menu.aiDone': 'نسخه {version} آماده شد و داخل ویرایشگر باز شد. توضیح مدار پایین آمده؛ درباره همین مدار هر سؤالی داری همین‌جا بپرس، یا اشکالش را بگو تا اصلاحش کنم.',
  'menu.aiOpenEditor': 'باز کردن در ویرایشگر',
  'menu.aiNewCircuit': 'مدار جدید',
  'menu.aiSend': 'ارسال',
  'menu.aiQuotaHint': 'گفت‌وگو و سؤال سهمیه ساخت کم نمی‌کند · VIP دائمی روزی ۵۰، مدیرها نامحدود',
  'menu.aiUnlimited': 'مدیر: طراحی مدار نامحدود',
  'menu.aiError': 'مشکلی پیش آمد؛ دوباره امتحان کن.',
  'menu.aiNotCircuit': 'من Vara AI هستم و فقط مدار PLC می‌سازم. مداری را که می‌خواهی توضیح بده؛ مثلاً:',
  'menu.aiAmbiguous': 'من فقط مدار PLC می‌سازم. لطفاً مدارت را واضح‌تر توضیح بده: چه چیزی باید روشن، خاموش یا کنترل شود؟ مثلاً:',
  'menu.aiLoginRequired': 'برای استفاده از هوش مصنوعی وارد حسابت شو و اینترنت را بررسی کن.',
  'menu.aiBuildFailed': 'ساخت مدار انجام نشد؛ دوباره امتحان کن.',
  'menu.aiOffline': 'اتصال اینترنت برقرار نیست.',
  'menu.aiErrAuth': 'برای استفاده از هوش مصنوعی وارد حسابت شو.',
  'menu.aiErrSession': 'نشست تو تمام شده است؛ دوباره وارد شو.',
  'menu.aiErrPrompt': 'توضیح مدار را کوتاه و واضح بنویس.',
  'menu.aiErrConstraints': 'این محدودیت‌ها ممکن نیست؛ حداقل و حداکثرها را اصلاح کن و دوباره امتحان کن.',
  'menu.aiErrNotApproved': 'حساب تو هنوز فعال نیست.',
  'menu.aiErrQuota': 'سهمیه امروز هوش مصنوعی تمام شده است؛ فردا دوباره امتحان کن.',
  'menu.aiErrInvalid': 'با این محدودیت‌ها مدار معتبر ساخته نشد؛ حداقل و حداکثرها را تغییر بده و دوباره امتحان کن.',
  'menu.aiErrUnavailable': 'مدل‌های رایگان هوش مصنوعی الان شلوغ‌اند و جواب ندادند؛ مدار ساخته نشد و سهمیه‌ات برگردانده شد. چند دقیقه دیگر دوباره بگو بساز.',
  'menu.aiErrImpossible': 'با این محدودیت‌ها این مدار ساخته نمی‌شود؛ محدودیت متناقض را بردار و دوباره امتحان کن.',
  'menu.aiNewChat': 'گفت‌وگوی جدید',
  'menu.aiRevisionPlaceholder': 'درباره همین مدار سؤال بپرس یا اشکال/تغییرش را بنویس…',
  'menu.aiDiscussPlaceholder': 'درباره طراحی حرف بزن، جواب سؤال‌ها را بده یا بگو بساز…',
  'menu.aiShowOptions': 'انتخاب‌های طراحی',
  'menu.aiReadyBuild': 'طراحی آماده است؛ بسازش یا باز هم حرف بزنیم.',
  'menu.aiThinking': 'در حال فکر کردن…',
  'menu.aiRevisionDone': 'نسخه اصلاح‌شده {version} آماده شد و داخل ویرایشگر باز شد. توضیحش پایین آمده؛ درباره‌اش سؤال بپرس یا اشکال باقی‌مانده را همین‌جا بگو.',
  'menu.aiVersion': 'نسخه {version}',
  'menu.aiVersions': 'نسخه‌های مدار',
  'menu.aiMemoryHint': 'این گفت‌وگو و نسخه‌های مدار روی همین دستگاه ذخیره می‌مانند.',
  'menu.aiErrContext': 'مدار قبلی دیگر معتبر نیست؛ گفت‌وگوی جدید شروع کن.',
  'menu.aiStyle': 'سبک مدار',
  'menu.aiStyleAuto': 'خودکار',
  'menu.aiStyleClassic': 'کلاسیک کارگاهی',
  'menu.aiStyleSfc': 'ترتیبی (SFC)',
  'menu.aiFeedbackQ': 'این مدار درست بود؟',
  'menu.aiCorrect': 'درست بود',
  'menu.aiWrong': 'درست نبود',
  'menu.aiReasonPlaceholder': 'اشکالش چه بود؟ (اختیاری)',
  'menu.aiSubmitFeedback': 'ثبت بازخورد',
  'menu.aiFeedbackThanks': 'ممنون! این مدار به‌عنوان مدار تأییدشده ذخیره شد تا دفعه بعد سریع‌تر تحویل داده شود.',
  'menu.aiFeedbackWrongThanks': 'ممنون که گفتی؛ دفعه بعد دوباره ساخته می‌شود. اشکالش را همین‌جا بنویس تا اصلاحش کنم.',
  'menu.tab.stl': 'نمای STL',
  'menu.tab.rules': 'قوانین زیمنس',
  'menu.tab.templates': 'قالب‌ها',
  'menu.tab.exports': 'خروجی‌ها',
  'menu.tab.sim': 'شبیه‌سازی',
  'menu.tab.simFull': 'شبیه‌سازی پیشرفته',
  'menu.tab.presets': 'نمونه‌ها',
  'menu.tab.symbols': 'سمبل‌ها',
  'menu.tab.plc': 'PLC',
  'menu.tab.upgrade': 'ارتقا به VIP',
  'menu.tab.contact': 'تماس با ما',
  'menu.tab.admin': 'پنل مدیریت',
  'menu.vipShort': 'VIP',
  'menu.trialShort': 'آزمایشی {days} روز',
  'menu.lockedBadge': 'قفل',
  'menu.templatesTitle': 'کتابخانه قالب‌های صنعتی',
  'menu.templatesSubtitle':
    'یک مدار صنعتی آماده را لمس کنید تا پروژه جدیدی از روی آن ساخته و بلافاصله باز شود.',
  'menu.openTemplate': 'باز کردن',
  'menu.exportsTitle': 'خروجی‌های پروژه — {name}',
  'menu.exportsSubtitle':
    'گزارش چاپی PDF، تصویر باکیفیت مدار نردبانی PNG، کد STL یا فایل پشتیبان JSON بگیرید.',
  'menu.exportsGuideTitle': 'راهنمای آموزش‌های اپ',
  'menu.exportsGuideDesc': 'برای دیدن آموزش گام‌به‌گام استفاده از اپ و خروجی‌های آن، این بخش را باز کن.',
  'menu.exportsSectionOb1': 'خروجی مستقیم SIMATIC Manager',
  'menu.exportsSectionJson': 'پشتیبان‌گیری پروژه (JSON)',
  'menu.exportsSectionOther': 'اسناد، تصویر و کد STL',
  'menu.exportPdfTitle': 'خروجی PDF',
  'menu.exportPdfDesc': 'گزارش قابل چاپ شامل نام پروژه، شبکه‌ها و STL',
  'menu.exportPngTitle': 'خروجی تصویر مدار (PNG)',
  'menu.exportPngDesc': 'دانلود تصویر رندرشده مدار نردبانی',
  'menu.viewStlTitle': 'مشاهده / کپی کد STL',
  'menu.viewStlDesc': 'کد لیست دستورات SIMATIC S7 (STL / AWL)',
  'menu.exportAwlTitle': 'خروجی OB1 برای SIMATIC Manager',
  'menu.exportAwlDesc':
    'درون‌ریزی فایل .awl از مسیر Sources → External Source → Compile در SIMATIC Manager',
  'menu.exportsSectionTia': 'خروجی مستقیم TIA Portal',
  'menu.exportTiaTitle': 'خروجی OB1 برای TIA Portal (.awl)',
  'menu.exportTiaDesc':
    'درون‌ریزی فایل .awl از مسیر External source files → Add new external file → Generate blocks from source (فقط S7-300/400/1500)',
  'menu.exportTiaChooseTitle': 'خروجی برای TIA Portal',
  'menu.exportTiaChooseDesc': 'بزن و فرمت را انتخاب کن: لدر، SCL یا STL',
  'menu.tiaChooserTitle': 'فرمت خروجی TIA Portal',
  'menu.tiaChooserSubtitle': 'برای TIA Portal کدام فرمت را می‌خواهی؟',
  'menu.exportTiaLadTitle': 'لدر Ladder (.xml)',
  'menu.exportTiaLadDesc':
    'برنامه در TIA Portal به شکل لدر باز می‌شود (SimaticML). وارد کردن آن ابزار Openness می‌خواهد؛ کشیدن فایل داخل پنجره TIA ممکن است کار نکند.',
  'menu.exportTiaSclTitle': 'SCL (.scl) — برای S7-1200/1500',
  'menu.exportTiaSclDesc':
    'سورس خارجی SCL از مسیر External source files → Add new external file → Generate blocks from source؛ روی S7-1200 هم کار می‌کند.',
  'menu.tiaChooserCancel': 'انصراف',
  'menu.exportJsonTitle': 'خروجی JSON',
  'menu.exportJsonDesc': 'نسخه کامل پروژه و مقادیر Word',
  'menu.importJsonTitle': 'ورودی JSON',
  'menu.importJsonDesc': 'بارگذاری فایل پروژه .json ذخیره‌شده قبلی',
  'menu.exportsSectionSample': 'فایل نمونه آموزشی',
  'menu.exportSample74Title': 'نمونه کامل هر ۷۴ قطعه',
  'menu.exportSample74Desc':
    'دانلود فایل JSON آموزشی شامل هر ۷۴ قطعه برای تست، یادگیری و دادن به هوش مصنوعی',
  'menu.exportSample74Failed': 'دانلود فایل نمونه انجام نشد؛ دوباره تلاش کن.',
  'menu.invalidJson': 'فایل JSON پروژه معتبر نیست.',
  'menu.simTitle': 'شبیه‌سازی پیشرفته PLC',
  'menu.simSubtitle':
    'اجرای تک‌اسکن، تنظیم ضریب سرعت اجرا و ثبت زمان‌بندی‌شده تغییرات I/O.',
  'menu.stepScanTitle': 'اسکن گام‌به‌گام',
  'menu.scansCount': 'اسکن‌ها: {count}',
  'menu.stepScanBtn': 'یک گام (+۱ چرخه اسکن)',
  'menu.simSpeedTitle': 'سرعت شبیه‌سازی',
  'menu.ioHistoryTitle': 'تاریخچه I/O ({count})',
  'menu.clear': 'پاک کردن',
  'menu.ioHistoryLocked':
    'در طرح رایگان قفل است — برای مشاهده تغییرات I/O با زمان دقیق، به VIP ارتقا دهید یا دوره ۱ روزه (هر ایمیل یک بار) را شروع کنید.',
  'menu.ioHistoryEmpty':
    'هنوز تغییری در I/O ثبت نشده است. وضعیت را به شروع ببرید یا گام بزنید و ورودی‌ها را تغییر دهید.',
  'menu.stlHeader': 'لیست دستورات SIMATIC S7 (STL / AWL)',
  'menu.vipRequired': 'نیازمند VIP',
  'menu.copied': 'کپی شد',
  'menu.copyStl': 'کپی STL',
  'menu.stlLockedTitle': 'مشاهده و کپی کد STL قفل است',
  'menu.stlLockedDesc':
    'برای مشاهده و کپی کد کامل SIMATIC S7 STL/AWL به VIP ارتقا دهید یا دوره رایگان ۱ روزه (هر ایمیل یک بار) را فعال کنید.',
  'menu.upgradeBtn': 'ارتقا',
  'menu.rulesHeader': 'بررسی قوانین SIMATIC S7 LAD زیمنس',
  'menu.errorsCount': '{count} {unit}',
  'menu.errorOne': 'خطا',
  'menu.errorMany': 'خطا',
  'menu.warnCount': '{count} هشدار',
  'menu.infoCount': '{count} نکته',
  'menu.validLad': 'LAD معتبر',
  'menu.sourcePrefix': 'منبع: {source}',
  'menu.docsTitle': 'مرجع مستندات زیمنس:',
  'menu.docsLine1':
    '• TIA Portal Info System V21: قوانین استفاده از المان‌های LAD، شاخه‌ها و اتصالات ممنوعه',
  'menu.docsLine2': '• مجموعه راهنمای سیستم SIMATIC S7-1200',
  'menu.docsLine3': '• راهنمای مرجع Ladder Logic (LAD) برای S7-300/400 (A5E00706949-01)',
  'menu.presetsIntro': 'بارگذاری یک برنامه نمونه SIMATIC S7 (قابل بازگردانی با Undo):',
  'menu.symbolsIntro': 'جدول سمبل‌ها / تگ‌های PLC (نمایش زیر کنتاکت‌ها و در پنل I/O):',
  'menu.tagPlaceholder': 'تگ',
  'menu.scanCycleLabel': 'چرخه اسکن OB1 در PLC',
  'menu.msUnit': '{ms} میلی‌ثانیه',
  'menu.canvasThemeLabel': 'ظاهر صفحه مدار نردبانی',
  'menu.themeDark': 'تیره TIA',
  'menu.themeLight': 'روشن کاغذی',
  'menu.resetIoBtn': 'بازنشانی I/O و حافظه',
  'menu.contactTitle': 'تماس با ما',
  'menu.contactSubtitle': 'برای ارتباط در تلگرام یکی از مخاطبین زیر را لمس کنید.',
  'menu.telegramLine': 'تلگرام · {handle}',
  'menu.adminTitle': 'پنل مدیریت',
  'menu.adminDesc':
    'تایید و مدیریت حساب‌های ثبت‌نام‌شده — فقط نوید و متین. پنل به همان API سرور وصل است؛ ثبت‌نام‌های در انتظار، تایید، رد، تعلیق، تغییر مشخصات، بازیابی رمز، VIP و تمدید از آنجا انجام می‌شود.',
  'menu.adminOpenBtn': 'باز کردن پنل مدیریت',

  // App toasts, banners, dialogs & VIP lock reasons
  'app.toastStop': 'وضعیت PLC به توقف تغییر کرد',
  'app.toastRun': 'وضعیت PLC به شروع تغییر کرد',
  'app.toastNewNet': 'شبکه جدید اضافه شد',
  'app.toastF8OpenPin': 'شاخه باز در پایه {pin} ایجاد شد — محل بستن و دستور را انتخاب کنید',
  'app.toastF8OpenMain': 'شاخه باز ایجاد شد — محل بستن را انتخاب کنید و دستور بزنید',
  'app.toastF9Extended': 'شاخه F9 به راست گسترش یافت',
  'app.toastF9Hint': 'یک کنتاکت داخل شاخه انتخاب کنید که در سمت راست همسایه داشته باشد',
  'app.toastEmptyLegAdded': 'مسیر موازی خالی اضافه شد — یک دستور انتخاب کنید',
  'app.toastBranchClosed': 'شاخه در {label} بسته شد',
  'app.toastChosenPoint': 'نقطه انتخاب‌شده',
  'app.toastBranchUnclosed': 'اتصال شاخه باز شد',
  'app.toastClearedPin': 'ردیف پایه {pin} پاک شد',
  'app.toastElementDeleted': 'المان حذف شد',
  'app.toastEmptyBranchDeleted': 'شاخه خالی حذف شد',
  'app.toastBranchDeleted': 'شاخه حذف شد',
  'app.toastRungCleared': 'ریل شبکه پاک شد',
  'app.toastMinOneNetwork': 'حداقل یک شبکه لازم است',
  'app.toastNetworkDeleted': 'شبکه حذف شد و بقیه شماره‌گذاری مجدد شدند',
  'app.toastResetIo': 'ورودی/خروجی، حافظه، Wordها، تایمرها و شمارنده‌ها بازنشانی شدند',
  'app.toastAddedIo': '{addr} به پنل I/O اضافه شد',
  'app.toastRemovedIo': '{addr} حذف شد',
  'app.toastLoadedPreset': 'بارگذاری شد: {name}',
  'app.toastExportedJson': 'پروژه با نام simatic-lad-project.json ذخیره شد',
  'app.toastImportedJson': 'پروژه وارد شد',
  'app.toastExportedPdf': 'گزارش PDF دانلود شد',
  'app.toastExportedPng': 'تصویر PNG مدار دانلود شد',
  'app.toastExportedAwl': 'فایل {filename} دانلود شد',
  'app.toastExportedAwlStlWarn':
    'هشدار: شبکه‌های {list} ممکن است در SIMATIC Manager به‌صورت STL باقی بمانند',
  'app.toastExportWeb': 'در حال دانلود {filename} — پوشه دانلود مرورگر را بررسی کنید',
  'app.toastExportNativeShare':
    'فایل {filename} در {dir} ذخیره شد — از پنجره اشتراک‌گذاری برای ذخیره یا ارسال استفاده کنید',
  'app.toastExportNativeSavedOnly': 'فایل {filename} در {dir} ذخیره شد',
  'app.toastExportAwlStlSuffix':
    ' · توجه: شبکه‌های {list} ممکن است در SIMATIC Manager به‌صورت STL باقی بمانند',
  'app.toastExportWarnSuffix':
    ' · توجه: {count} هشدار در شبکه‌های {list} — جزئیات داخل فایل نوشته شده است',
  'app.toastExportFailed': 'ذخیره فایل {filename} انجام نشد: {reason}',
  'app.exportDirDocuments': 'پوشه Documents',
  'app.exportDirCache': 'حافظه موقت برنامه (Cache)',
  'app.exportDirData': 'فضای ذخیره برنامه (Data)',
  'app.shareDialogTitle': 'ذخیره یا اشتراک‌گذاری {filename}',
  'app.toastF8Blocked': 'درج شاخه F8 طبق قوانین LAD زیمنس مجاز نیست.',
  'app.toastInsertBlocked': 'درج در این محل طبق قوانین LAD زیمنس مجاز نیست.',
  'app.toastUpdateBlocked': 'تغییر طبق قوانین LAD زیمنس مجاز نیست.',
  'app.vipStepReason': 'اجرای گام‌به‌گام اسکن یک قابلیت شبیه‌سازی VIP است.',
  'app.vipSpeedReason': 'کنترل سرعت شبیه‌سازی (0.25x – 2x) یک قابلیت VIP است.',
  'app.vipHistoryReason': 'تاریخچه تغییرات I/O یک قابلیت شبیه‌سازی VIP است.',
  'app.vipHistoryRunReason': 'ثبت تاریخچه زمان‌دار I/O در حالت شروع یک قابلیت VIP است.',
  'app.vipJsonReason': 'خروجی و ورودی JSON یک قابلیت VIP است.',
  'app.vipJsonImportReason': 'ورود پروژه از فایل JSON یک قابلیت VIP است.',
  'app.vipPdfReason': 'خروجی گزارش چاپی PDF یک قابلیت VIP است.',
  'app.vipPngReason': 'خروجی تصویر PNG مدار نردبانی یک قابلیت VIP است.',
  'app.vipStlReason': 'مشاهده و کپی کد STL یک قابلیت VIP است.',
  'app.vipAwlReason': 'خروجی OB1 برای SIMATIC Manager (.awl) یک قابلیت VIP است.',
  'app.vipTiaReason': 'خروجی OB1 برای TIA Portal (.awl) یک قابلیت VIP است.',
  'app.vipTiaSclReason': 'خروجی SCL برای TIA Portal (.scl) یک قابلیت VIP است.',
  'app.vipTiaLadReason': 'خروجی لدر برای TIA Portal (.xml) یک قابلیت VIP است.',
  'app.exportOfflineVerify':
    'بررسی دسترسی VIP ممکن نشد — خروجی‌های VIP به اتصال اینترنت نیاز دارند. اتصال را بررسی کنید و دوباره تلاش کنید. قابلیت‌های رایگان آفلاین هم کار می‌کنند.',
  'app.trialOffline':
    'شروع دوره آزمایشی ۱ روزه (هر ایمیل یک بار) به اتصال اینترنت نیاز دارد. اتصال را بررسی کنید و دوباره تلاش کنید.',
  'app.trialFailed': 'شروع دوره آزمایشی در حال حاضر ممکن نشد. کمی بعد دوباره تلاش کنید.',
  'app.dismissErrorAria': 'بستن خطا',
  'app.deleteNetTitle': 'شبکه NW{index} حذف شود؟',
  'app.deleteNetBody':
    'کل این شبکه حذف می‌شود و شبکه‌های باقی‌مانده به ترتیب شماره‌گذاری مجدد می‌شوند. در صورت نیاز می‌توانید Undo بزنید.',
  'app.emptyBranchWord': 'شاخه خالی',
  'app.branchLabel': 'شاخه',
  'app.closesWord': 'متصل به {label}',
  'app.openWord': 'باز',
  'app.pinSuffix': 'پایه {label}',
  'app.cannotRunPrefix': 'اجرا ممکن نیست: {net} — {detail}{suffix}',
  'app.ruleLabel': 'قانون {num}',
  'app.moreErrors': ' (+{count} خطای دیگر)',
  'app.moreErrorOne': 'خطا',
  'app.moreErrorMany': 'خطا',
  'app.sourceRun': 'شروع',
  'app.sourceStep': 'STEP',
  'app.runBlockedHeaderTap': 'اجرا ممکن نیست — ابتدا موارد قوانین زیمنس را برطرف کنید',
  'app.runBlockedHeaderAutoStop': 'شبیه‌سازی متوقف شد — موردی در قوانین زیمنس شناسایی شد',
  'app.tapIssueHint': 'برای رفتن به شبکه و مشاهده توضیح کامل قانون، روی هر مورد لمس کنید',
  'app.severityError': 'خطا',
  'app.severityWarning': 'هشدار',
  'app.runBlockedAria': 'اجرا مسدود است ({count} مورد) — برای جزئیات لمس کنید',
  // Local Vara AI permanent-VIP / HMI keys (kept in the v1.5.1 merge)
  'vip.aiLockReason':
    'Vara AI فقط مخصوص کاربران VIP دائمی است. حساب رایگان و دوره آزمایشی ۱ روزه نمی‌توانند از آن استفاده کنند؛ برای ساخت مدار با هوش مصنوعی به VIP دائمی ارتقا دهید.',
  'upgrade.benefit.ai.title': 'ساخت مدار با Vara AI (فقط VIP دائمی)',
  'upgrade.benefit.ai.desc':
    'مدار PLC را فارسی یا انگلیسی توضیح دهید تا Vara AI داخل ویرایشگر بسازدش: VIP دائمی روزی ۵۰ مدار و مدیرها نامحدود. حساب رایگان و دوره آزمایشی ۱ روزه نمی‌توانند از Vara AI استفاده کنند.',
  'menu.aiErrVipOnly': 'Vara AI فقط مخصوص کاربران VIP دائمی است. حساب رایگان و دوره آزمایشی ۱ روزه نمی‌توانند از آن استفاده کنند.',
  'menu.aiErrProviderBusy': 'مدل‌های رایگان هوش مصنوعی الان شلوغ‌اند و جواب ندادند؛ مدار ساخته نشد و سهمیه‌ات برگردانده شد. چند دقیقه دیگر دوباره بگو بساز.',
  'menu.aiErrGate': 'مدار را تحویل ندادم چون در تست خودکار رد شد و یکی از شرط‌های درخواست را کامل نکرد. سهمیه‌ات برگردانده شد.',
  'menu.aiErrServer': 'سرور Vara هنگام ساخت مدار خطای داخلی داد؛ مدار تحویل نشد و سهمیه‌ات برگردانده شد. دوباره امتحان کن.',
  'menu.aiErrNetwork': 'گوشی به سرور Vara وصل نشد. اینترنت یا فیلترشکن را بررسی کن و دوباره امتحان کن؛ مشکل از مدار نیست.',
  'menu.aiErrTimeout': 'درخواست خیلی طول کشید و قبل از رسیدن مدار قطع شد. اگر مدار تحویل نشده باشد سهمیه‌ات برگردانده می‌شود؛ دوباره امتحان کن.',
  'menu.tab.hmi': 'پنل HMI',
  'app.vipHmiReason': 'پنل اپراتوری HMI امکان VIP است.',
  'menu.exportBlockWarn':
    'هشدار: فایل خروجی تعریف بلوک‌های FC 105 و FC 106 و FC 22 و FB 41 را در خود دارد. کامپایل آن در پروژه‌ای که بلوک واقعی زیمنس با این شماره‌ها دارد، آن‌ها را بازنویسی می‌کند. اول پروژه‌ات را بررسی کن.',
};

export const translations = { en, fa } as const;

export function interpolate(
  template: string,
  vars?: Record<string, string | number>
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    vars[k] !== undefined ? String(vars[k]) : `{${k}}`
  );
}

/**
 * Localizes default/generated network titles (e.g. "Network 1" or empty title)
 * strictly at render/display time without mutating saved project data or
 * altering user-customized titles.
 */
export function localizeNetworkTitle(
  rawTitle: string | undefined,
  index: number,
  lang: Language
): string {
  const trimmed = (rawTitle ?? '').trim();
  if (!trimmed) {
    return interpolate(translations[lang]['ladder.defaultNetTitle'], { index });
  }
  if (lang === 'fa') {
    const m = /^(?:Network|نتورک)\s+(\d+|[۰-۹]+)$/i.exec(trimmed);
    if (m) {
      return `شبکه ${m[1]}`;
    }
  }
  return rawTitle ?? '';
}

// =====================================================================
// Industrial Templates & Presets Display Localization (UI chrome only;
// underlying PLC networks, addresses & user symbols remain untouched)
// =====================================================================

const TEMPLATE_FA: Record<string, { name: string; summary: string }> = {
  'tpl-direct-motor-seal-in': {
    name: 'راه‌اندازی مستقیم موتور با خودنگهدار',
    summary:
      'مدار استارت/استپ سه-سیمه با کنتاکت خودنگهدار Q0.0 و اینترلاک NC استپ و بی‌متال اضافه‌بار.',
  },
  'tpl-star-delta': {
    name: 'راه‌انداز ستاره-مثلث (Star-Delta)',
    summary:
      'کنتاکتور اصلی (Q0.0)، تایمر تبدیل ۳ ثانیه‌ای TON (T1) و اینترلاک متقابل ستاره (Q0.1) و مثلث (Q0.2).',
  },
  'tpl-forward-reverse': {
    name: 'موتور چپ‌گرد و راست‌گرد',
    summary:
      'راه‌انداز دوجهته با اینترلاک متقابل NC بین Q0.0 و Q0.1 و استپ و اضافه‌بار مشترک.',
  },
  'tpl-conveyor-sensors': {
    name: 'نوار نقاله با سنسورها و شمارنده',
    summary:
      'نوار نقاله خودکار با فتوسل ورودی (I0.2)، توقف در سنسور خروجی (I0.3) و شمارنده بسته‌بندی ۵ تایی (C1).',
  },
  'tpl-traffic-light': {
    name: 'چراغ راهنمایی با توالی تایمرها',
    summary:
      'کنترل‌کننده چرخه‌ای ۳ فاز چراغ راهنمایی (سبز ۴ ثانیه ← زرد ۲ ثانیه ← قرمز ۴ ثانیه) با تایمرهای سری TON T1–T3.',
  },
};

export function getTemplateCopy(
  id: string,
  fallbackName: string,
  fallbackSummary: string,
  lang: Language
): { name: string; summary: string } {
  if (lang === 'fa' && TEMPLATE_FA[id]) {
    return TEMPLATE_FA[id];
  }
  return { name: fallbackName, summary: fallbackSummary };
}

const PRESET_FA: Record<string, { name: string; summary: string }> = {
  'default-suite': {
    name: 'مجموعه شروع S7 (NW1–NW4: خودنگهدار + SR + F8 + AND)',
    summary:
      'مدار خودنگهدار موتور، فلیپ‌فلاپ SR پمپ، شاخه تودرتوی F8 با تایمر TON و مدار سری I0.1 AND I0.2 روی Q0.1.',
  },
  's5-timers-math': {
    name: 'تایمر S5، شمارنده، مقایسه و ریاضی',
    summary:
      'تایمر تاخیر در وصل S_ODT، شمارنده کلاسیک S_CU، جمع ADD_I با مقایسه‌گر CMP >=I و بلوک MOVE/WAND_W.',
  },
  'jump-save-word': {
    name: 'پرش JMP/LBL، بوبین میانی (#)، SAVE (BR) و شیفت Word',
    summary:
      'پرش شرطی از روی NW2 وقتی I0.0 فعال است، خروجی میانی، ذخیره در BR و شیفت کلمه‌ای SHL_W.',
  },
  'motor-latch': {
    name: 'مدار کلاسیک خودنگهدار موتور (I0.0 / I0.1 ← Q0.0)',
    summary: 'مدار تک‌شبکه‌ای استارت/استپ موتور با حفاظت اضافه‌بار.',
  },
  'sr-rs-compare': {
    name: 'مقایسه اولویت فلیپ‌فلاپ SR و RS',
    summary:
      'مقایسه همزمان SR با اولویت Reset (M0.0 ← Q0.0) و RS با اولویت Set (M0.1 ← Q0.1).',
  },
  'f8-nested': {
    name: 'شاخه موازی چندسطحی تودرتو (F8)',
    summary: 'منطق قفل ایمنی موازی تودرتو برای نمایش شاخه‌گیری بازگشتی F8.',
  },
  'batch-counter': {
    name: 'شمارنده دسته‌ای قطعات (CTU + CTD + TOF)',
    summary:
      'شمارش ۳ پالس روی I0.0 با شمارنده CTU C1، فعال‌سازی Q0.0 و نگه‌داشتن خروجی Q0.1 با تایمر TOF.',
  },
  blank: {
    name: 'پروژه خالی (۱ شبکه خالی)',
    summary: 'شروع تازه با یک شبکه تمیز در OB1 آماده درج دستورات.',
  },
};

export function getPresetCopy(
  id: string,
  fallbackName: string,
  fallbackSummary: string,
  lang: Language
): { name: string; summary: string } {
  if (lang === 'fa' && PRESET_FA[id]) {
    return PRESET_FA[id];
  }
  return { name: fallbackName, summary: fallbackSummary };
}

// =====================================================================
// Box Pin Descriptions (from plcEngine getBoxPinSpecs)
// =====================================================================

const PIN_DESC_FA: Record<string, string> = {
  'Set Logic': 'منطق Set (تنظیم)',
  'Reset Logic (Dominant)': 'منطق Reset (اولویت‌دار)',
  'Reset Logic': 'منطق Reset (بازنشانی)',
  'Set Logic (Dominant)': 'منطق Set (اولویت‌دار)',
  'Start Input': 'ورودی شروع',
  'Timer Input': 'ورودی تایمر',
  'Count Up': 'شمارش صعودی',
  'Count Down': 'شمارش نزولی',
  'Preset Set (PV)': 'بارگذاری پیش‌تنظیم (PV)',
  'Load Preset (PV)': 'بارگذاری پیش‌تنظیم (PV)',
};

export function translatePinDesc(desc: string, lang: Language): string {
  if (lang === 'en') return desc;
  return PIN_DESC_FA[desc] ?? desc;
}

// =====================================================================
// Branch Closing Labels & Details (without mutating AST strings)
// =====================================================================

export function translateBranchShortLabel(raw: string, lang: Language): string {
  if (lang === 'en') return raw;
  if (raw === 'end of rung') return 'انتهای ریل';
  if (raw === 'unclosed') return 'باز';
  let m = /^at (.+?) pin$/.exec(raw);
  if (m) return `پایه ${m[1]}`;
  m = /^at (.+)$/.exec(raw);
  if (m) return `${m[1]}`;
  m = /^after (.+)$/.exec(raw);
  if (m) return `بعد از ${m[1]}`;
  return raw;
}

export function translateBranchOptionLabel(raw: string, lang: Language): string {
  if (lang === 'en') return raw;
  if (raw === 'End of rung') return 'انتهای ریل';
  let m = /^At (.+?) pin \((.+)\)$/.exec(raw);
  if (m) return `پایه ${m[1]} (${m[2]})`;
  m = /^At (.+?) pin \(after (.+)\)$/.exec(raw);
  if (m) return `پایه ${m[1]} (بعد از ${m[2]})`;
  m = /^After (.+?) · At (.+?) pin \((.+)\)$/.exec(raw);
  if (m) return `بعد از ${m[1]} · پایه ${m[2]} (${m[3]})`;
  m = /^After (.+?) · At (.+)$/.exec(raw);
  if (m) return `بعد از ${m[1]} · به ${m[2]}`;
  m = /^After (.+?) · End of rung$/.exec(raw);
  if (m) return `بعد از ${m[1]} · انتهای ریل`;
  m = /^End of rung \(parallel to (.+)\)$/.exec(raw);
  if (m) return `انتهای ریل (موازی با ${m[1]})`;
  m = /^After (.+)$/.exec(raw);
  if (m) return `بعد از ${m[1]}`;
  return raw;
}

export function translateBranchOptionDetail(raw: string, lang: Language): string {
  if (lang === 'en') return raw;
  if (raw === 'Closes branch at the end of the rung') {
    return 'شاخه را در انتهای ریل می‌بندد';
  }
  if (raw === 'Closes at the end of the rung') {
    return 'در انتهای ریل بسته می‌شود';
  }
  let m = /^Connects directly into (.+?) pin$/.exec(raw);
  if (m) return `مستقیماً به پایه ${m[1]} متصل می‌شود`;
  m = /^End of logic · connects into (\S+) (.+)$/.exec(raw);
  if (m) return `انتهای منطق · اتصال به ${m[1]} ${m[2]}`;
  m = /^Connects into (\S+) (\S+) (.+?) pin$/.exec(raw);
  if (m) return `اتصال به پایه ${m[3]} از ${m[1]} ${m[2]}`;
  m = /^(Mid-row|Mid-rung) · joins before (.+)$/.exec(raw);
  if (m) return `${m[1] === 'Mid-row' ? 'میانه ردیف' : 'میانه ریل'} · اتصال پیش از ${m[2]}`;
  m = /^End of (.+?) pin row \((.+)\)$/.exec(raw);
  if (m) return `انتهای ردیف پایه ${m[1]} (${m[2]})`;
  m = /^Joins at right rail after (.+) \(parallel outputs\)$/.exec(raw);
  if (m) return `اتصال به ریل راست بعد از ${m[1]} (خروجی‌های موازی)`;
  return raw;
}

// =====================================================================
// Siemens LAD Validation & Placement Guard Translation
// =====================================================================

const RULE_TITLE_FA: Record<string, string> = {
  'Invalid network termination': 'پایان نامعتبر شبکه',
  'Constant on NO/NC contact': 'ثابت روی کنتاکت NO/NC',
  'Edge detection at left margin': 'تشخیص لبه در حاشیه چپ',
  'Coil inside block pin row': 'بوبین داخل ردیف پایه بلوک',
  'Coil branch must start at power rail': 'شاخه بوبین باید از ریل تغذیه شروع شود',
  'Missing preceding logic before coil': 'نبود منطق قبلی پیش از بوبین',
  'Coil not at end of rung': 'بوبین در انتهای ریل نیست',
  'Logic after plain output coil': 'منطق بعد از بوبین خروجی ساده',
  'End-of-network coil not at end': 'بوبین پایانی در انتهای شبکه نیست',
  'Main branch is empty': 'شاخه اصلی خالی است',
  'Unclosed branch (open end)': 'شاخه باز (انتهای متصل‌نشده)',
  'Box branch not at power rail': 'شاخه دارای بلوک در ریل تغذیه نیست',
  'Too many outputs in network': 'تعداد زیاد خروجی در شبکه',
  'Multiple jump instructions': 'چند دستور پرش در شبکه',
  'Multiple jump labels': 'چند برچسب پرش در شبکه',
  'Timer/counter Q output unconnected': 'خروجی Q تایمر/شمارنده متصل نیست',
};

function translateRuleSourceRef(sourceRef: string, lang: Language): string {
  if (lang === 'en') return sourceRef;
  return sourceRef
    .replace(
      "TIA Portal Info System V21: 'Rules for the use of LAD elements'",
      'TIA Portal Info System V21: «قوانین استفاده از المان‌های LAD»'
    )
    .replace(
      "TIA Portal Info System V21: 'Rules for branches in LAD'",
      'TIA Portal Info System V21: «قوانین شاخه‌ها در LAD»'
    )
    .replace(
      "TIA Portal Info System V21: 'Prohibited interconnections in LAD'",
      'TIA Portal Info System V21: «اتصالات ممنوعه در LAD»'
    )
    .replace(
      'LAD for S7-300/400 Reference Manual (A5E00706949-01)',
      'راهنمای مرجع LAD برای S7-300/400 (A5E00706949-01)'
    )
    .replace('S7-1200 System Manual Collection', 'مجموعه راهنمای سیستم S7-1200')
    .replace(
      'Scan cycle note (allowed in Siemens LAD)',
      'نکته چرخه اسکن (در Siemens LAD مجاز است)'
    )
    .replace(
      'SIMATIC Manager LAD/STL compatibility',
      'سازگاری LAD/STL در SIMATIC Manager'
    );
}

export function translateRuleViolation(
  v: RuleViolation,
  lang: Language
): { title: string; message: string; sourceRef: string } {
  if (lang === 'en') {
    return { title: v.title, message: v.message, sourceRef: v.sourceRef };
  }

  let title = RULE_TITLE_FA[v.title] ?? v.title;
  let m = /^(SR|RS) must be right-most in branch$/.exec(v.title);
  if (m) title = `${m[1]} باید آخرین المان سمت راست در شاخه باشد`;
  m = /^Duplicate coil (.+)$/.exec(v.title);
  if (m) title = `بوبین تکراری ${m[1]}`;

  let message = v.message;
  if (
    v.message ===
    'Every network must terminate with a coil or box (not a comparator, P/N edge, or midline output).'
  ) {
    message =
      'هر شبکه باید به یک بوبین یا بلوک ختم شود (نه مقایسه‌گر، تشخیص لبه P/N یا خروجی میانی).';
  } else if (
    (m = /^Network ends with comparator box (\S+); comparators cannot terminate a LAD network\.$/.exec(v.message))
  ) {
    message = `شبکه با بلوک مقایسه‌گر ${m[1]} تمام شده است؛ مقایسه‌گرها نمی‌توانند پایان‌دهنده شبکه LAD باشند.`;
  } else if (
    (m = /^Network ends with edge-detection instruction (\S+); edge instructions cannot terminate a LAD network\.$/.exec(v.message))
  ) {
    message = `شبکه با دستور تشخیص لبه ${m[1]} تمام شده است؛ دستورات لبه نمی‌توانند پایان‌دهنده شبکه LAD باشند.`;
  } else if (
    v.message ===
    'Network ends with midline output (#); every network must terminate with a coil or box.'
  ) {
    message =
      'شبکه با خروجی میانی (#) تمام شده است؛ هر شبکه باید به یک بوبین یا بلوک ختم شود.';
  } else if (
    (m = /^Network ends with (\S+); every network must terminate with a coil or output box\.$/.exec(v.message))
  ) {
    message = `شبکه با ${m[1]} تمام شده است؛ هر شبکه باید به یک بوبین یا بلوک خروجی ختم شود.`;
  } else if (
    (m = /^Contact (\S+) uses constant "(.+?)"\. Siemens LAD forbids TRUE\/FALSE constants on NO\/NC contacts\.$/.exec(v.message))
  ) {
    message = `کنتاکت ${m[1]} از ثابت "${m[2]}" استفاده می‌کند. در Siemens LAD استفاده از ثابت‌های TRUE/FALSE روی کنتاکت‌های NO/NC ممنوع است.`;
  } else if (
    (m = /^RLO edge instruction \|(\S+)\| cannot sit directly at the left power rail; add a preceding contact\.$/.exec(v.message))
  ) {
    message = `دستور لبه RLO یعنی |${m[1]}| نمی‌تواند مستقیماً روی ریل تغذیه چپ قرار گیرد؛ ابتدا یک کنتاکت قبلی اضافه کنید.`;
  } else if (
    (m = /^Coil (\S+) cannot be placed inside a block input pin row\.$/.exec(v.message))
  ) {
    message = `بوبین ${m[1]} را نمی‌توان داخل ردیف پایه ورودی بلوک قرار داد.`;
  } else if (
    (m = /^Coil (\S+) \((.+?)\) sits in a parallel branch that does not start directly at the power rail\.$/.exec(v.message))
  ) {
    message = `بوبین ${m[1]} (${m[2]}) در شاخه موازی‌ای قرار دارد که مستقیماً از ریل تغذیه شروع نمی‌شود.`;
  } else if (
    (m = /^(\S+) requires at least one preceding logic operation before it\.$/.exec(v.message))
  ) {
    message = `${m[1]} به حداقل یک عملیات منطقی پیش از خود نیاز دارد.`;
  } else if (
    (m = /^(SR|RS) flip-flop box must be the right-most instruction inside its branch\.$/.exec(v.message))
  ) {
    message = `بلوک فلیپ‌فلاپ ${m[1]} باید راست‌ترین دستور داخل شاخه خود باشد.`;
  } else if (
    v.message ===
    'Two output coils in series on one rung are not allowed; coil must be at the end of the rung or in parallel branches.'
  ) {
    message =
      'قرار دادن دو بوبین خروجی به‌صورت سری روی یک ریل مجاز نیست؛ بوبین باید در انتهای ریل یا در شاخه‌های موازی باشد.';
  } else if (
    (m = /^Plain coil \((.+?)\) belongs only at the right end; no contact or logic may follow it on the same rung\.$/.exec(v.message))
  ) {
    message = `بوبین ساده (${m[1]}) فقط در انتهای سمت راست قرار می‌گیرد و پس از آن در همان ریل نباید کنتاکت یا منطقی بیاید.`;
  } else if (
    (m = /^(\S+) \((.+?)\) must be at the end of the network\.$/.exec(v.message))
  ) {
    message = `${m[1]} (${m[2]}) باید در انتهای شبکه قرار گیرد.`;
  } else if (
    v.message ===
    'A simultaneous branch can only be inserted if the main branch already contains an element.'
  ) {
    message = 'شاخه موازی فقط زمانی قابل درج است که شاخه اصلی از قبل حداقل یک المان داشته باشد.';
  } else if (
    v.message ===
    'All elements and branches must be connected with no open ends; choose a closing point.'
  ) {
    message = 'همه المان‌ها و شاخه‌ها باید متصل باشند و انتهای باز نداشته باشند؛ نقطه بستن را انتخاب کنید.';
  } else if (
    v.message ===
    'A parallel branch containing a box must always start directly at the power rail.'
  ) {
    message = 'شاخه موازی دارای بلوک باید همیشه مستقیماً از ریل تغذیه شروع شود.';
  } else if (
    (m = /^Network has (\d+) output elements; S7-300\/400 allows max 16 output elements per network\.$/.exec(v.message))
  ) {
    message = `شبکه دارای ${m[1]} المان خروجی است؛ در S7-300/400 حداکثر ۱۶ المان خروجی در هر شبکه مجاز است.`;
  } else if (
    (m = /^Network contains (\d+) jump instructions \(JMP\/JMPN\); only one is allowed per network\.$/.exec(v.message))
  ) {
    message = `شبکه دارای ${m[1]} دستور پرش (JMP/JMPN) است؛ فقط یکی در هر شبکه مجاز است.`;
  } else if (
    (m = /^Network contains (\d+) jump labels \(LBL\); only one is allowed per network\.$/.exec(v.message))
  ) {
    message = `شبکه دارای ${m[1]} برچسب پرش (LBL) است؛ فقط یکی در هر شبکه مجاز است.`;
  } else if (v.message === 'last write wins in scan order') {
    message = 'آخرین نوشتن در ترتیب اسکن برنده می‌شود';
  } else if (
    v.message ===
    'Network ends with a timer/counter box whose Q output is not connected — connect Q to a coil/output; in SIMATIC Manager this network may stay STL.'
  ) {
    message =
      'شبکه با بلوک تایمر/شمارنده تمام شده و خروجی Q آن متصل نیست — Q را به یک بوبین/خروجی وصل کنید؛ در SIMATIC Manager این شبکه ممکن است به‌صورت STL باقی بماند.';
  }

  return {
    title,
    message,
    sourceRef: translateRuleSourceRef(v.sourceRef, lang),
  };
}

export function translatePlacementGuardReason(reason: string, lang: Language): string {
  if (lang === 'en') return reason;
  let m: RegExpExecArray | null;
  if (reason === 'No active network selected.') return 'هیچ شبکه فعالی انتخاب نشده است.';
  if (
    reason ===
    'Rule 4: Add at least one element to the pin main branch before opening an F8 branch.'
  ) {
    return 'قانون ۴: پیش از باز کردن شاخه F8، حداقل یک المان به شاخه اصلی پایه اضافه کنید.';
  }
  if (
    reason ===
    'Rule 4: Add an element to the main branch before inserting an F8 simultaneous branch.'
  ) {
    return 'قانون ۴: پیش از درج شاخه موازی F8، یک المان به شاخه اصلی اضافه کنید.';
  }
  if (reason === 'Rule 2: S7-300/400 allows max 16 output elements per network.') {
    return 'قانون ۲: در S7-300/400 حداکثر ۱۶ المان خروجی در هر شبکه مجاز است.';
  }
  if (reason === 'Rule 6: Only one jump instruction (JMP/JMPN) is allowed per network.') {
    return 'قانون ۶: فقط یک دستور پرش (JMP/JMPN) در هر شبکه مجاز است.';
  }
  if (reason === 'Rule 6: Only one jump label (LBL) is allowed per network.') {
    return 'قانون ۶: فقط یک برچسب پرش (LBL) در هر شبکه مجاز است.';
  }
  if (reason === 'Rule 2/5: Output coils cannot be placed inside a block input pin row.') {
    return 'قانون ۲/۵: بوبین‌های خروجی را نمی‌توان داخل ردیف پایه ورودی بلوک قرار داد.';
  }
  if (
    (m = /^Rule 8: \|(\S+)\| edge detection cannot be at the left margin(?: of a branch)?; insert a contact first\.$/.exec(reason))
  ) {
    return `قانون ۸: تشخیص لبه |${m[1]}| نمی‌تواند در ابتدای خط قرار گیرد؛ ابتدا یک کنتاکت درج کنید.`;
  }
  if ((m = /^Rule 5: (\S+) requires a preceding logic operation before it\.$/.exec(reason))) {
    return `قانون ۵: ${m[1]} به یک عملیات منطقی پیش از خود نیاز دارد.`;
  }
  if (
    reason ===
    'Rule 2: A coil in a parallel branch is only allowed when that branch starts at the power rail.'
  ) {
    return 'قانون ۲: بوبین در شاخه موازی فقط زمانی مجاز است که آن شاخه از ریل تغذیه شروع شود.';
  }
  if (
    reason ===
    'Rule 5: A parallel branch containing a box must always start directly at the power rail.' ||
    reason ===
    'Rule 5: A parallel branch containing a box must start directly at the power rail.'
  ) {
    return 'قانون ۵: شاخه موازی دارای بلوک باید مستقیماً از ریل تغذیه شروع شود.';
  }
  if ((m = /^Rule 5: (SR|RS) box must be the right-most instruction in a branch\.$/.exec(reason))) {
    return `قانون ۵: بلوک ${m[1]} باید راست‌ترین دستور داخل شاخه باشد.`;
  }
  if (
    reason === 'Rule 2: No contact or logic may follow a coil on the same rung.' ||
    reason === 'Rule 2: No contact or logic may follow an output coil on the same rung.'
  ) {
    return 'قانون ۲: پس از بوبین خروجی در همان ریل نباید کنتاکت یا منطق دیگری قرار گیرد.';
  }
  if (
    reason ===
    'Rule 2: Plain output coil belongs at the right end; no contact or logic may follow a coil.'
  ) {
    return 'قانون ۲: بوبین خروجی ساده باید در انتهای سمت راست باشد و بعد از آن کنتاکت یا منطقی مجاز نیست.';
  }
  if (reason === 'Rule 7: TRUE/FALSE constants are not allowed on NO/NC contacts.') {
    return 'قانون ۷: استفاده از ثابت‌های TRUE/FALSE روی کنتاکت‌های NO/NC مجاز نیست.';
  }
  return reason;
}

// =====================================================================
// Server API Error & Status Message Translation
// =====================================================================

const SERVER_MSG_FA: Record<string, string> = {
  'Wrong username or password': 'نام کاربری یا رمز عبور اشتباه است',
  'Too many login attempts. Please wait a minute and try again.':
    'تلاش‌های ناموفق ورود بیش از حد مجاز بوده است. لطفاً یک دقیقه صبر کنید و دوباره تلاش کنید.',
  'Please enter your username or Gmail.': 'لطفاً نام کاربری یا جیمیل خود را وارد کنید.',
  'Please enter a valid username or Gmail.': 'لطفاً یک نام کاربری یا جیمیل معتبر وارد کنید.',
  'Unable to send your request right now. Please try again.':
    'در حال حاضر امکان ارسال درخواست نیست. دوباره تلاش کنید.',
  'If the account exists, your request was sent to the admin':
    'در صورت وجود حساب، درخواست شما برای مدیر ارسال شد',
  'Please enter a full name.': 'لطفاً نام کامل را وارد کنید.',
  'Please enter your full name.': 'لطفاً نام و نام خانوادگی خود را وارد کنید.',
  'Please choose a username: 3-20 characters, letters, numbers or underscore.':
    'لطفاً یک نام کاربری انتخاب کنید: ۳ تا ۲۰ کاراکتر شامل حروف، عدد یا زیرخط.',
  'Username must be 3-20 lowercase letters, numbers, or underscores.':
    'نام کاربری باید ۳ تا ۲۰ کاراکتر شامل حروف کوچک، عدد یا زیرخط باشد.',
  'Username must be 3-20 characters: lowercase letters, numbers, or underscore.':
    'نام کاربری باید ۳ تا ۲۰ کاراکتر شامل حروف کوچک، عدد یا زیرخط باشد.',
  'Please enter a valid @gmail.com address.': 'لطفاً یک نشانی معتبر @gmail.com وارد کنید.',
  'Password must be at least 8 characters.': 'رمز عبور باید حداقل ۸ کاراکتر باشد.',
  'Password must be 8-200 characters.': 'رمز عبور باید بین ۸ تا ۲۰۰ کاراکتر باشد.',
  'Please enter your current password.': 'لطفاً رمز عبور فعلی خود را وارد کنید.',
  'New password must be at least 8 characters.': 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.',
  'New password must be 8-200 characters.': 'رمز عبور جدید باید بین ۸ تا ۲۰۰ کاراکتر باشد.',
  'New password must be different from your current password.':
    'رمز عبور جدید باید با رمز فعلی متفاوت باشد.',
  'This account already exists.': 'این حساب کاربری از قبل وجود دارد.',
  'Please choose another one.': 'لطفاً نام دیگری انتخاب کنید.',
  'This username is already taken.': 'این نام کاربری قبلاً ثبت شده است.',
  'This username is already taken. Please choose another one.':
    'این نام کاربری قبلاً ثبت شده است. لطفاً نام دیگری انتخاب کنید.',
  'This Gmail is already registered.': 'این جیمیل قبلاً ثبت شده است.',
  'Please enter a valid mobile number.': 'لطفاً یک شماره موبایل معتبر وارد کنید.',
  'This mobile number is already registered.': 'این شماره موبایل قبلاً ثبت شده است.',
  'This mobile number or username is already registered.': 'این شماره موبایل یا نام کاربری قبلاً ثبت شده است.',
  'The verification code is incorrect or expired.': 'کد تأیید نادرست است یا مهلت آن تمام شده است.',
  'Please wait a minute before requesting a new code.': 'برای درخواست کد جدید لطفاً یک دقیقه صبر کنید.',
  'Too many code requests today. Please try again tomorrow.': 'درخواست کد امروز بیش از حد مجاز بوده است. لطفاً فردا دوباره تلاش کنید.',
  'SMS sending is not configured yet.': 'ارسال پیامک هنوز فعال نشده است. لطفاً بعداً دوباره تلاش کنید.',
  'Could not send the SMS code. Please try again.': 'ارسال کد پیامکی انجام نشد. لطفاً دوباره تلاش کنید.',
  'The 1-day VIP trial was already used with this mobile number.': 'دوره آزمایشی ۱ روزه با این شماره موبایل قبلاً استفاده شده است.',
  'Registration already received; waiting for approval.':
    'ثبت‌نام قبلاً دریافت شده و در انتظار تایید است.',
  'Registration received. Navid must approve it before you can sign in.':
    'ثبت‌نام دریافت شد. پیش از ورود باید توسط نوید تایید شود.',
  'Your registration is waiting for approval.': 'ثبت‌نام شما در انتظار تایید است.',
  'Your registration is waiting for Navid’s approval.': 'ثبت‌نام شما در انتظار تایید نوید است.',
  'This registration was rejected.': 'این ثبت‌نام رد شده است.',
  'This account is suspended.': 'این حساب کاربری معلق شده است.',
  'This account has expired.': 'مدت اعتبار این حساب به پایان رسیده است.',
  'This account has expired. Ask Navid to renew it.':
    'مدت اعتبار این حساب به پایان رسیده است. از نوید بخواهید آن را تمدید کند.',
  'Username or Gmail must be 200 characters or fewer.':
    'نام کاربری یا جیمیل نباید بیشتر از ۲۰۰ کاراکتر باشد.',
  'You already have a pending change request.': 'شما هم‌اکنون یک درخواست تغییر در انتظار دارید.',
  'You already have a pending change request. Withdraw it before submitting another.':
    'شما هم‌اکنون یک درخواست تغییر در انتظار دارید. پیش از ثبت درخواست جدید، آن را لغو کنید.',
  'Please enter a new username or Gmail different from your current value.':
    'لطفاً نام کاربری یا جیمیل جدیدی متفاوت با مقدار فعلی وارد کنید.',
  'Please enter a new username or Gmail different from your current one.':
    'لطفاً نام کاربری یا جیمیل جدیدی متفاوت با مقدار فعلی وارد کنید.',
  'Change request submitted. It will apply once approved in the Admin Panel.':
    'درخواست تغییر ثبت شد و پس از تایید در پنل مدیریت اعمال می‌شود.',
  'Change request submitted. Waiting for admin approval.':
    'درخواست تغییر ثبت شد و در انتظار تایید مدیر است.',
  'Pending change request withdrawn.': 'درخواست تغییر در انتظار لغو شد.',
  'No pending change request to withdraw.': 'درخواست در انتظاری برای لغو وجود ندارد.',
  'No pending change request found.': 'درخواست تغییر در انتظاری یافت نشد.',
  'Current password is incorrect.': 'رمز عبور فعلی اشتباه است.',
  'Password updated successfully.': 'رمز عبور با موفقیت تغییر یافت.',
  'Request sent, waiting for admin.': 'درخواست ارسال شد، در انتظار تایید مدیر.',
  'VIP request sent.': 'درخواست VIP ارسال شد.',
  'Your account already has VIP access.': 'حساب شما هم‌اکنون دسترسی VIP دارد.',
  'VIP is already active on this admin account.':
    'دسترسی VIP هم‌اکنون برای این حساب مدیر فعال است.',
  'VIP is already active on this account.': 'دسترسی VIP هم‌اکنون برای این حساب فعال است.',
  'Not authenticated': 'احراز هویت انجام نشده است',
  'Session expired': 'نشست کاربری منقضی شده است',
  'Invalid API path': 'مسیر درخواست نامعتبر است',
  'Not found': 'یافت نشد',
  'Internal server error': 'خطای داخلی سرور',
};

export function translateServerMessage(msg: string, lang: Language): string {
  if (lang === 'en') return msg;
  const trimmed = msg.trim();
  if (SERVER_MSG_FA[trimmed]) return SERVER_MSG_FA[trimmed];
  return msg;
}
