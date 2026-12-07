import { FormEvent, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { auth, FIREBASE_PROJECT_ID, googleProvider } from '../firebase';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  pendingVerificationUser: User | null;
  inactiveSellerEmail: string | null;
  onEmailVerifiedRefresh: () => Promise<void>;
  onPendingRegistrationMeta: (meta: { name: string; phone: string }) => void;
}

type AuthMode = 'login' | 'register' | 'reset';

function mapFirebaseAuthError(code: string): { message: string; needsProviderEnable?: boolean } {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'E-mail ou senha incorretos. Confira seus dados e tente novamente.' };
    case 'auth/invalid-email':
      return { message: 'Digite um endereço de e-mail válido.' };
    case 'auth/email-already-in-use':
      return { message: 'Este e-mail já está cadastrado. Acesse pela aba "Entrar".' };
    case 'auth/weak-password':
      return { message: 'A senha deve ter pelo menos 6 caracteres.' };
    case 'auth/too-many-requests':
      return { message: 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.' };
    case 'auth/popup-closed-by-user':
      return { message: 'Janela de login do Google fechada antes de concluir.' };
    case 'auth/operation-not-allowed':
      return {
        message:
          'O login por E-mail e Senha ainda precisa ser ativado no Firebase Console deste projeto. Você pode ativá-lo no link abaixo ou entrar agora com Google.',
        needsProviderEnable: true,
      };
    default:
      return { message: 'Não foi possível concluir a autenticação. Tente novamente.' };
  }
}

export function AuthScreen({
  pendingVerificationUser,
  inactiveSellerEmail,
  onEmailVerifiedRefresh,
  onPendingRegistrationMeta,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`;

  const clearFeedback = () => {
    setErrorMsg('');
    setInfoMsg('');
    setNeedsProviderEnable(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Informe o e-mail de acesso.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg(
          'Enviamos um link de redefinição de senha para o seu e-mail. Verifique sua caixa de entrada ou spam.'
        );
        return;
      }

      if (mode === 'register') {
        if (name.trim().length < 2) {
          setErrorMsg('Informe o nome completo do vendedor.');
          return;
        }
        if (password.length < 6) {
          setErrorMsg('A senha deve ter no mínimo 6 caracteres.');
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('As senhas digitadas não conferem.');
          return;
        }

        onPendingRegistrationMeta({ name: name.trim(), phone: phone.trim() });
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user);
        setInfoMsg(
          'Conta de vendedor criada! Enviamos um link de confirmação para o seu e-mail.'
        );
        return;
      }

      // Login mode
      if (!password) {
        setErrorMsg('Informe sua senha.');
        return;
      }
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const mapped = mapFirebaseAuthError(code);
      setErrorMsg(mapped.message);
      setNeedsProviderEnable(Boolean(mapped.needsProviderEnable));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    clearFeedback();
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const mapped = mapFirebaseAuthError(code);
      setErrorMsg(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationUser) return;
    clearFeedback();
    setSubmitting(true);
    try {
      await sendEmailVerification(pendingVerificationUser);
      setInfoMsg('Novo e-mail de confirmação enviado. Verifique sua caixa de entrada ou spam.');
    } catch {
      setErrorMsg('Aguarde um minuto antes de solicitar outro e-mail de confirmação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    clearFeedback();
    setSubmitting(true);
    try {
      await onEmailVerifiedRefresh();
      if (auth.currentUser && !auth.currentUser.emailVerified) {
        setErrorMsg(
          'Seu e-mail ainda consta como não confirmado. Clique no link enviado para sua caixa de entrada e tente novamente.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <aside className="lg:w-[44%] xl:w-[42%] bg-[#12263A] text-white p-8 sm:p-12 flex flex-col justify-between gap-10">
        <div className="flex items-center gap-3.5">
          <BrandLogo size="md" />
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white">G-leds</div>
            <div className="text-xs text-slate-300">Iluminação LED e Materiais Elétricos</div>
          </div>
        </div>

        <div className="space-y-5 max-w-md">
          <div className="h-1 w-12 bg-[#F5A623] rounded-full" />
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-white">
            Portal de Orçamentos e Pedidos em Nuvem
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Acesse com seu usuário e senha para digitar orçamentos, salvar clientes, gerar PDFs
            comerciais e controlar vencimentos de boletos com sincronização em tempo real.
          </p>

          <div className="pt-2 space-y-3 text-xs text-slate-200/90 border-t border-white/10">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#F5A623] shrink-0" />
              <span>Cada vendedor acessa com conta própria e histórico salvo na nuvem</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#F5A623] shrink-0" />
              <span>Catálogo completo com 781 itens e cadastro automático de novos produtos</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#F5A623] shrink-0" />
              <span>Geração imediata de PDF G-leds e controle financeiro de boletos</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5">
          <span>WhatsApp Comercial: (16) 99394-9847</span>
          <span className="font-mono text-slate-300">G-leds Cloud</span>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          {inactiveSellerEmail ? (
            <div className="space-y-4">
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Acesso desativado
                </h2>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  A conta de vendedor <strong className="text-slate-900">{inactiveSellerEmail}</strong>{' '}
                  foi marcada como inativa pelo administrador da G-leds. Solicite a reativação para
                  voltar a lançar orçamentos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Sair desta conta
              </button>
            </div>
          ) : pendingVerificationUser ? (
            <div className="space-y-5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <MailCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Confirme seu e-mail
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Enviamos um link de confirmação para{' '}
                  <strong className="text-slate-900">{pendingVerificationUser.email}</strong>. Abra
                  o e-mail, clique no link de verificação e depois clique no botão abaixo para entrar
                  no banco de dados da G-leds.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleCheckVerification()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-50 rounded-lg transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${submitting ? 'animate-spin' : ''}`} />
                  Já confirmei meu e-mail — Entrar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleResendVerification()}
                  className="w-full px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-50 rounded-lg transition-colors"
                >
                  Reenviar link de confirmação
                </button>
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="w-full px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
                >
                  Trocar conta / Voltar ao login
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mode Tabs */}
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {mode === 'login'
                      ? 'Entrar no Sistema'
                      : mode === 'register'
                        ? 'Cadastrar Vendedor'
                        : 'Recuperar Senha'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {mode === 'login'
                      ? 'Use seu e-mail e senha cadastrados para acessar seus orçamentos.'
                      : mode === 'register'
                        ? 'Crie sua conta de vendedor para salvar orçamentos no banco de dados.'
                        : 'Informe o e-mail cadastrado para receber o link de nova senha.'}
                  </p>
                </div>

                {mode !== 'reset' && (
                  <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        clearFeedback();
                      }}
                      className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                        mode === 'login'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Entrar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        clearFeedback();
                      }}
                      className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                        mode === 'register'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Criar Conta
                    </button>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{errorMsg}</span>
                  </div>
                  {needsProviderEnable && (
                    <a
                      href={firebaseProvidersUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block font-semibold text-[#162C42] underline underline-offset-2"
                    >
                      Abrir Firebase Console → Ativar E-mail/senha
                    </a>
                  )}
                </div>
              )}

              {infoMsg && (
                <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nome do Vendedor *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ex: Carlos Silva"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        WhatsApp / Telefone
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(16) 99999-0000"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    E-mail (Usuário) *
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vendedor@gleds.com.br"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
                  />
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Senha *
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            clearFeedback();
                          }}
                          className="text-xs font-medium text-[#162C42] hover:underline"
                        >
                          Esqueci a senha
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Confirmar Senha *
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita sua senha"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#162C42]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#162C42] hover:bg-[#1E3A57] disabled:opacity-50 rounded-lg transition-colors"
                >
                  {mode === 'login' ? (
                    <>
                      <LogIn className="w-4 h-4" />
                      {submitting ? 'Entrando...' : 'Entrar'}
                    </>
                  ) : mode === 'register' ? (
                    <>
                      <UserPlus className="w-4 h-4" />
                      {submitting ? 'Cadastrando...' : 'Criar Conta de Vendedor'}
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      {submitting ? 'Enviando...' : 'Enviar link de recuperação'}
                    </>
                  )}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      clearFeedback();
                    }}
                    className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    Voltar para Entrar
                  </button>
                )}
              </form>

              {mode !== 'reset' && (
                <>
                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="px-3 text-[11px] font-medium text-slate-400">ou acesse com</span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleGoogleLogin()}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    Entrar com Google
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
