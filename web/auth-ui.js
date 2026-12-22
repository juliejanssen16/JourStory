function authDialog(mode='signin'){
 const config=JSAuth.config(),signup=mode==='signup',reset=mode==='reset';
 const title=reset?'Reset your password':signup?'Create your account':'Sign in to JourStory';
 dialog(title,'<p>JourStory uses its own account service. No ChatGPT account is needed.</p>'+
 (config.googleReady&&!reset?'<button type="button" class="secondary auth-google" data-auth-action="google">Continue with Google</button><div class="auth-divider">or use email</div>':'')+
 '<form id="jourstory-auth-form" data-mode="'+mode+'"><div class="field"><label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" required maxlength="254" autocomplete="email"></div>'+
 (reset?'':'<div class="field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" required '+(signup?'minlength="15" autocomplete="new-password"':'autocomplete="current-password"')+' maxlength="128">'+(signup?'<small>Use at least 15 characters, preferably a unique passphrase.</small>':'')+'</div>')+
 (signup?'<label class="legal-check"><input type="checkbox" name="age" required> I am at least 18 years old.</label>':'')+
 '<p class="error-text" role="alert"></p><button class="primary auth-submit" type="submit">'+title+'</button></form><div class="dialog-actions">'+
 (reset||signup?'<button class="text-button" data-auth-action="signin">Back to sign in</button>':'<button class="text-button" data-auth-action="reset">Forgot password?</button>')+
 (config.registrationOpen&&config.emailRegistration&&!signup&&!reset?'<button class="text-button" data-auth-action="signup">Create an account</button>':'')+'</div>'+
 (!config.registrationOpen?'<p class="fineprint">New account registration is currently paused.</p>':''));
 bindAuthForm(document.querySelector('#jourstory-auth-form'));
}
function recoveryDialog(){dialog('Choose a new password','<form id="jourstory-recovery-form"><div class="field"><label for="new-password">New password</label><input id="new-password" name="password" type="password" minlength="15" maxlength="128" required autocomplete="new-password"></div><p class="error-text" role="alert"></p><button class="primary" type="submit">Update password</button></form>');bindAuthForm(document.querySelector('#jourstory-recovery-form'))}
window.addEventListener('jourstory-recovery',()=>recoveryDialog());
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-auth-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 try{if(b.dataset.authAction==='signout')await JSAuth.signOut();else if(b.dataset.authAction==='google')await JSAuth.google();else authDialog(b.dataset.authAction)}catch(error){toast(error.message)}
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
   if(form.id==='jourstory-recovery-form')message=await JSAuth.changePassword(password);
   else if(form.dataset.mode==='signup')message=await JSAuth.signUp(email,password);
   else if(form.dataset.mode==='reset')message=await JSAuth.reset(email);
   else{await JSAuth.signIn(email,password);dismiss();toast('Signed in.');await init();return;}
   if(message){dismiss();toast(message)}
  }catch(error){errorBox.textContent=error?.message||'Sign-in failed. Please try again.'}
  finally{pending=false;button.disabled=false;button.textContent=original}
 };
 form.addEventListener('submit',submit);
 button.addEventListener('click',submit);
}
