import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { isCode } from '@/api/client';
import { errorText, fieldErrors } from '@/api/errors';
import { useSession } from '@/auth/session';
import { AuthField, AuthLink, AuthPrimaryButton, AuthShell, isValidAuthEmail, validateAuthEmail } from '@/components/AuthShell';
import { FOOD_PHOTOS } from '@/components/Brand';
import { ErrorBox } from '@/components/ui';

export default function Login() {
  const { signIn } = useSession();
  const router = useRouter();
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const totpRef = useRef<TextInputInstance>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [needMfa, setNeedMfa] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean; totp?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  const fe = fieldErrors(err);
  const emailTrimmed = email.trim();
  const emailLocalErr = touched.email || submitted ? validateAuthEmail(email) : undefined;
  const passwordLocalErr = (touched.password || submitted) && !password ? 'Vui lòng nhập mật khẩu.' : undefined;
  const totpLocalErr =
    needMfa && (touched.totp || submitted) && totp.trim().length < 6 ? 'Nhập đủ 6 chữ số mã xác thực.' : undefined;

  const emailErr = fe.email ?? emailLocalErr;
  const passwordErr = fe.password ?? passwordLocalErr;
  const totpErr = isCode(err, 'mfa_invalid') ? errorText(err) : totpLocalErr;

  const submit = async () => {
    if (busy) return;
    setSubmitted(true);
    const eErr = validateAuthEmail(email);
    const pErr = !password ? 'Vui lòng nhập mật khẩu.' : undefined;
    const tErr = needMfa && totp.trim().length < 6 ? 'Nhập đủ 6 chữ số mã xác thực.' : undefined;
    if (eErr || pErr || tErr) {
      if (eErr) emailRef.current?.focus();
      else if (pErr) passwordRef.current?.focus();
      else if (tErr) totpRef.current?.focus();
      return;
    }

    setBusy(true);
    setErr(null);
    try {
      await signIn(emailTrimmed, password, totp.trim() || undefined);
    } catch (e) {
      if (isCode(e, 'mfa_required', 'mfa_invalid')) setNeedMfa(true);
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      mode="login"
      onSwitchMode={(target) => {
        if (target === 'register') router.replace('/dang-ky');
      }}
      testID="screen-login"
      photo={FOOD_PHOTOS.bunDau}
      photoLabel="Mẹt bún đậu với chả cốm, thịt luộc, đậu rán và dưa chuột"
      heroTitle="Hôm nay nhà mình ăn gì?"
      heroText="Đăng nhập để xem tủ lạnh, gợi ý mâm cơm và theo dõi bữa ăn.">
      <AuthField
        inputRef={emailRef}
        label="Email"
        icon="mail"
        placeholder="ban@example.com"
        autoCorrect={false}
        testID="login-email"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (err) setErr(null);
        }}
        onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        inputMode="email"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        valid={!emailErr && isValidAuthEmail(email)}
        error={emailErr}
      />
      <AuthField
        inputRef={passwordRef}
        label="Mật khẩu"
        labelRight={<AuthLink label="Quên mật khẩu?" compact testID="go-forgot" onPress={() => router.push('/quen-mat-khau')} />}
        icon="lock"
        placeholder="Nhập mật khẩu của bạn"
        testID="login-password"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          if (err) setErr(null);
        }}
        onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType={needMfa ? 'next' : 'go'}
        onSubmitEditing={() => {
          if (needMfa) totpRef.current?.focus();
          else void submit();
        }}
        error={passwordErr}
      />
      {needMfa ? (
        <AuthField
          inputRef={totpRef}
          label="Mã xác thực hai bước (6 chữ số)"
          icon="shield"
          placeholder="000000"
          testID="login-totp"
          value={totp}
          onChangeText={(v) => {
            setTotp(v.replace(/[^0-9]/g, '').slice(0, 6));
            if (err) setErr(null);
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, totp: true }))}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          maxLength={6}
          returnKeyType="go"
          onSubmitEditing={() => {
            void submit();
          }}
          error={totpErr}
        />
      ) : null}
      {err && !isCode(err, 'mfa_invalid') ? <ErrorBox message={errorText(err)} /> : null}
      <AuthPrimaryButton label="Đăng nhập" accessibilityLabel="Đăng nhập" testID="login-submit" loading={busy} onPress={() => void submit()} />
    </AuthShell>
  );
}
