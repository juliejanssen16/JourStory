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
}
function recoveryDialog(){dialog('Choose a new password','<form id="jourstory-recovery-form"><div class="field"><label for="new-password">New password</label><input id="new-password" name="password" type="password" minlength="15" maxlength="128" required autocomplete="new-password"></div><p class="error-text" role="alert"></p><button class="primary" type="submit">Update password</button></form>')}
window.addEventListener('jourstory-recovery',()=>recoveryDialog());
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-auth-action]');if(!b)return;ev.preventDefault();ev.stopImmediatePropagation();
 try{if(b.dataset.authAction==='signout')await JSAuth.signOut();else if(b.dataset.authAction==='google')await JSAuth.google();else authDialog(b.dataset.authAction)}catch(error){toast(error.message)}
});
document.addEventListener('submit',async ev=>{
 const f=ev.target;if(!['jourstory-auth-form','jourstory-recovery-form'].includes(f.id))return;ev.preventDefault();ev.stopImmediatePropagation();
 const d=Object.fromEntries(new FormData(f)),b=f.querySelector('button[type=submit]');b.disabled=true;const errorBox=f.querySelector('.error-text');
 try{let message;if(f.id==='jourstory-recovery-form')message=await JSAuth.changePassword(d.password);else if(f.dataset.mode==='signup')message=await JSAuth.signUp(d.email,d.password);else if(f.dataset.mode==='reset')message=await JSAuth.reset(d.email);else await JSAuth.signIn(d.email,d.password);
 if(message){dismiss();toast(message)}}catch(error){errorBox.textContent=error.message}finally{b.disabled=false}
});
