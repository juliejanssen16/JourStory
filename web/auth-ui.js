function authDialog(mode='signin'){
 const config=JSAuth.config(),signup=mode==='signup',reset=mode==='reset';
 const title=reset?'Reset your password':signup?'Create your account':'Sign in to JourStory';
 dialog(title,'<p>JourStory uses its own account service. No ChatGPT account is needed. The 18+ beta requires verified email. Account creation is available only when registrations are open.</p>'+
 ((signup&&JSAuth.invitePending?.())?'<p class="notice-box">A private invitation was opened for this signup. It can be reserved only once; use your own email and verify it before creating a profile. If you refresh before submitting, reopen the original link.</p>':'')+
 (config.googleReady&&!reset?'<button type="button" class="secondary auth-google" data-auth-action="google">Continue with Google</button><div class="auth-divider">or use email</div>':'')+
 '<form id="jourstory-auth-form" data-mode="'+mode+'"><div class="field"><label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" required maxlength="254" autocomplete="email"></div>'+
 (reset?'':'<div class="field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" required '+(signup?'minlength="15" autocomplete="new-password"':'autocomplete="current-password"')+' maxlength="128">'+(signup?'<small>Use at least 15 characters, preferably a unique passphrase.</small>':'')+'</div>')+
 (signup?legalChecks():reset?'':'<label class="remember-login"><input type="checkbox" name="rememberLogin" id="remember-login" aria-describedby="remember-login-help"><span><strong>Keep me signed in</strong><small id="remember-login-help">On this browser for up to 30 days. Only choose this on a private device. Sign out anytime to clear the saved login. </small></span></label>')+
 '<p class="error-text" role="alert"></p><button class="primary auth-submit" type="submit">'+title+'</button></form><div class="dialog-actions">'+
 (reset||signup?'<button class="text-button" data-auth-action="signin">Back to sign in</button>':'<button class="text-button" data-auth-action="reset">Forgot password?</button><button class="text-button" data-auth-action="verify">Verify email with a code</button>')+
 (config.registrationOpen&&config.emailRegistration&&!signup&&!reset?'<button class="text-button" data-auth-action="signup">Create an account</button>':'')+'</div>'+
 (config.waitlistOpen&&!signup&&!reset?'<div class="notice-box"><p>Our little community is full for now.</p><button type="button" class="primary" data-waitlist-action="request">Request access</button></div>':!config.registrationOpen?'<p class="fineprint">New account registration is currently paused.</p>':''));
 bindAuthForm(document.querySelector('#jourstory-auth-form'));
}
function verificationDialog(email='',purpose='signup'){
 const reset=purpose==='reset';
 dialog(reset?'Verify your password reset':'Verify your email address','<p>'+(reset?'If this email has an account, we sent a verification code.':'If you already submitted your registration, open your email, copy the verification code and return here. You do not need to register again.')+' Check your spam folder if needed. Never share this code with anyone.</p>'+(!reset?'<p class="notice-box">If this page reloads or opens in a new tab, choose <strong>Continue email verification</strong> on the welcome screen. Use the same email address you registered with. If your code expired, send a fresh one. Verifying your email does not bypass age checks or account review.</p>':'')+'<form id="jourstory-code-form" data-mode="'+(reset?'reset':'signup')+'"><div class="field"><label for="verification-email">Email address</label><input id="verification-email" name="email" type="email" required autocomplete="email" value="'+e(email)+'"></div><div class="field"><label for="verification-code">Email code</label><input id="verification-code" name="code" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="one-time-code" required placeholder="Enter your code"></div><p class="error-text" role="alert"></p><button class="primary" type="submit">Verify code</button><button class="text-button" type="button" data-auth-action="resend-code">Send a fresh code</button></form><div class="dialog-actions"><button class="text-button" data-auth-action="signin">Back to sign in</button>'+(!reset?'<button class="text-button" data-auth-action="discard-verification">Forget this verification on this device</button>':'')+'</div>');
 bindAuthForm(document.querySelector('#jourstory-code-form'));
}
function recoveryDialog(){dialog('Choose a new password','<form id="jourstory-recovery-form"><div class="field"><label for="new-password">New password</label><input id="new-password" name="password" type="password" minlength="15" maxlength="128" required autocomplete="new-password"></div><p class="error-text" role="alert"></p><button class="primary" type="submit">Update password</button></form>');bindAuthForm(document.querySelector('#jourstory-recovery-form'))}
window.addEventListener('jourstory-recovery',()=>recoveryDialog());
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-auth-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 try{if(b.dataset.authAction==='signout'){if(typeof themeBeforeSignOut==='function')await themeBeforeSignOut();if(typeof presenceBeforeSignOut==='function')await presenceBeforeSignOut();if(typeof pushBeforeSignOut==='function')await pushBeforeSignOut();await JSAuth.signOut();}else if(b.dataset.authAction==='google')await JSAuth.google();else if(b.dataset.authAction==='verify')verificationDialog(JSAuth.verificationPending?.()?.email||'');else if(b.dataset.authAction==='discard-verification'){JSAuth.clearVerification?.();dismiss();await init();}else if(b.dataset.authAction==='resend-code'){const form=b.closest('form'),email=form.querySelector('[name=email]').value.trim();if(!form.querySelector('[name=email]').reportValidity())return;b.disabled=true;try{if(form.dataset.mode==='reset')await JSAuth.reset(email);else await JSAuth.resendCode(email);toast('If the address is eligible, a new code is on its way.')}finally{b.disabled=false;}}else authDialog(b.dataset.authAction)}catch(error){toast(error.message)}
});
// Bind directly to each rendered form, rather than relying on a global delegated
// submission listener shared with all unrelated social and consent forms.
function bindAuthForm(form){
 if(!form)return;
 const button=form.querySelector('button[type=submit]'),errorBox=form.querySelector('.error-text');
 let pending=false;
 const submit=async ev=>{
  ev.preventDefault();ev.stopImmediatePropagation();
  if(pending||!form.reportValidity())return;
  const email=form.querySelector('[name=email]')?.value.trim(),password=form.querySelector('[name=password]')?.value;
  pending=true;button.disabled=true;const original=button.textContent;
  button.textContent='Please wait…';errorBox.textContent='';
  try{
   let message;
   if(form.id==='jourstory-recovery-form'){message=await JSAuth.changePassword(password);dismiss();toast(message);await init();return;}
   else if(form.id==='jourstory-code-form'){await JSAuth.verifyCode(email,form.querySelector('[name=code]').value,form.dataset.mode);if(form.dataset.mode==='reset'){recoveryDialog();return;}dismiss();toast('Email verified.');await init();return;}
   else if(form.dataset.mode==='signup'){if(await JSAuth.signUp(email,password,acceptancePayload(form))){dismiss();await init();return;}verificationDialog(email,'signup');return;}
   else if(form.dataset.mode==='reset'){await JSAuth.reset(email);verificationDialog(email,'reset');return;}
   else{const remember=form.querySelector('[name=rememberLogin]')?.checked===true;const result=await JSAuth.signIn(email,password,remember);dismiss();toast(remember?(result?.remembered?'Signed in. This device will remember you.':'Signed in for this tab only; your browser could not save the login.'):'Signed in.');await init();return;}
   if(message){dismiss();toast(message)}
  }catch(error){if(form.dataset.mode==='signin'&&error?.code==='email_not_confirmed'){verificationDialog(email,'signup');return}errorBox.textContent=error?.message||'Sign-in failed. Please try again.'}
  finally{pending=false;button.disabled=false;button.textContent=original}
 };
 form.addEventListener('submit',submit);
 button.addEventListener('click',submit);
}
