import React, { useEffect, useState } from 'react';
import { errorMessage } from '../../utils/errors';
import SetupWizard from './SetupWizard';
import { tr, trMessage } from '../../i18n';

interface LoginPageProps {
  onLogin: (user: any) => void;
}

const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [step, setStep] = useState<
    'loading' | 'setup' | 'license' | 'login' | 'changePassword' | 'reset'
  >('loading');
  const [info, setInfo] = useState('');
  const [reset, setReset] = useState({
    code: '',
    username: '',
    password: '',
    confirm: '',
  });
  const [machineCode, setMachineCode] = useState('');
  const [licenseInfo, setLicenseInfo] = useState<any>(null);
  const [pendingUser, setPendingUser] = useState<any>(null);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [copied, setCopied] = useState(false);
  const [formData, setFormData] = useState({ username: '', password: '' });
  const [licenseKey, setLicenseKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [trialDays, setTrialDays] = useState(0);
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    window.api
      .getMachineCode()
      .then((code: string) => setMachineCode(code || ''))
      .catch(() => {});
  }, []);

  const checkLicense = async () => {
      try {
        const status: any = await window.api.getLicenseStatus();
        setTrialDays(status.trialDaysRemaining);
        setActivated(status.activated);
        if (status.machineCode) setMachineCode(status.machineCode);
        setLicenseInfo(status);
        if (status.canLogin) {
          setStep('login');
        } else {
          setError(trMessage(status.message));
          setStep('license');
        }
      } catch {
        setStep('login');
      }
  };

  useEffect(() => {
    const start = async () => {
      try {
        const setup: any = await window.api.getSetupStatus();
        if (setup?.machineCode) setMachineCode(setup.machineCode);
        if (setup?.needsSetup) {
          setStep('setup');
          return;
        }
      } catch {
        /* fall through to the normal login */
      }
      await checkLicense();
    };
    start();
  }, []);

  const handleResetWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (reset.password !== reset.confirm) {
      setError(tr("The new passwords do not match."));
      return;
    }
    setLoading(true);
    try {
      const res: any = await window.api.resetPasswordWithCode({
        code: reset.code.trim(),
        username: reset.username.trim(),
        newPassword: reset.password,
      });
      setReset({ code: '', username: '', password: '', confirm: '' });
      setFormData({ username: res.username, password: '' });
      setInfo(tr("Password changed. Log in as \"{0}\" with the new password.", { 0: res.username }));
      setStep('login');
    } catch (err) {
      setError(errorMessage(err, tr("Could not reset the password.")));
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async () => {
    setLoading(true);
    setError('');
    try {
      const res: any = await window.api.activateLicense(licenseKey);
      if (res.ok) {
        const status: any = await window.api.getLicenseStatus();
        setLicenseInfo(status);
        setActivated(status.activated);
        if (status.canLogin) {
          setStep('login');
        } else {
          setError(trMessage(status.message || res.message));
        }
      } else {
        setError(trMessage(res.message));
      }
    } catch (err: any) {
      setError(errorMessage(err, tr("Activation failed.")));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = { username: formData.username, password: formData.password };
      const user = await window.api.login(data);
      if (user?.mustChangePassword) {
        setPendingUser(user);
        setPw({ current: formData.password, next: '', confirm: '' });
        setStep('changePassword');
      } else if (user) {
        onLogin(user);
      } else {
        setError(tr("Invalid username or password."));
      }
    } catch (err: any) {
      setError(errorMessage(err, tr("Login failed.")));
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pw.next !== pw.confirm) {
      setError(tr("The new passwords do not match."));
      return;
    }
    setLoading(true);
    try {
      const user = await window.api.changePassword({
        currentPassword: pw.current,
        newPassword: pw.next,
      });
      onLogin(user);
    } catch (err: any) {
      setError(errorMessage(err, tr("Could not change the password.")));
    } finally {
      setLoading(false);
    }
  };

  const copyMachineCode = async () => {
    try {
      await navigator.clipboard.writeText(machineCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const machineCodeBox = (
    <div className="bg-gray-50 border rounded p-3 text-sm">
      <div className="text-gray-600 mb-1">
        {tr("Device ID (send this to your vendor to get a license key):")}
      </div>
      <div className="flex items-center justify-between">
        <span className="font-mono font-semibold tracking-wider">
          {machineCode || '...'}
        </span>
        <button
          type="button"
          onClick={copyMachineCode}
          className="text-blue-600 hover:text-blue-800 text-xs"
        >
          {copied ? tr("Copied") : tr("Copy")}
        </button>
      </div>
    </div>
  );

  if (step === 'setup') {
    return (
      <SetupWizard
        machineCode={machineCode}
        onDone={(message) => {
          setInfo(message);
          checkLicense();
        }}
      />
    );
  }

  if (step === 'reset') {
    const field =
      'mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-blue-500';
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="bg-white p-8 rounded-lg shadow-md w-[440px]">
          <h2 className="text-2xl font-bold text-center mb-2">{tr("Reset admin password")}</h2>
          <p className="text-center text-sm text-gray-600 mb-4">
            {tr("Call your vendor and read them this Device ID. They will give you a one-time reset code (valid for 24 hours).")}
          </p>
          <div className="mb-4">{machineCodeBox}</div>
          {error && (
            <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">{error}</div>
          )}
          <form onSubmit={handleResetWithCode} className="space-y-4">
            <label className="block text-sm font-medium text-gray-700">
              {tr("Reset code")}
              <input
                required
                value={reset.code}
                onChange={(e) => setReset((r) => ({ ...r, code: e.target.value }))}
                placeholder="IPOSR1...."
                className={`${field} font-mono text-xs`}
              />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              {tr("Admin or manager username")}
              <input
                required
                value={reset.username}
                onChange={(e) => setReset((r) => ({ ...r, username: e.target.value }))}
                className={field}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium text-gray-700">
                {tr("New password")}
                <input
                  type="password"
                  required
                  minLength={6}
                  value={reset.password}
                  onChange={(e) => setReset((r) => ({ ...r, password: e.target.value }))}
                  className={field}
                />
              </label>
              <label className="block text-sm font-medium text-gray-700">
                {tr("Confirm")}
                <input
                  type="password"
                  required
                  minLength={6}
                  value={reset.confirm}
                  onChange={(e) => setReset((r) => ({ ...r, confirm: e.target.value }))}
                  className={field}
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('login');
                }}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
              >
                {tr("Back")}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? tr("Saving...") : tr("Set new password")}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (step === 'changePassword') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="bg-white p-8 rounded-lg shadow-md w-[400px]">
          <h2 className="text-2xl font-bold text-center mb-2">
            {tr("Change your password")}
          </h2>
          <p className="text-center text-sm text-gray-600 mb-4">
            {pendingUser?.username
              ? tr("Hi {0}, please set a new password before continuing. The default password is not safe to keep.", { 0: pendingUser.username })
              : tr("Please set a new password before continuing. The default password is not safe to keep.")}
          </p>
          {error && (
            <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">
              {error}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">
                {tr("New password (at least 6 characters)")}
                <input
                  type="password"
                  value={pw.next}
                  minLength={6}
                  required
                  onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))}
                  className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                />
              </label>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">
                {tr("Confirm new password")}
                <input
                  type="password"
                  value={pw.confirm}
                  minLength={6}
                  required
                  onChange={(e) =>
                    setPw((p) => ({ ...p, confirm: e.target.value }))
                  }
                  className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? tr("Saving...") : tr("Save and continue")}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (step === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="text-gray-500">{tr("Checking...")}</div>
      </div>
    );
  }

  if (step === 'license') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="bg-white p-8 rounded-lg shadow-md w-[420px]">
          <h2 className="text-2xl font-bold text-center mb-2">{tr("Activate License")}</h2>
          {licenseInfo?.canLogin ? (
            <p className="text-center text-sm text-gray-600 mb-4">
              {activated
                ? tr("Licensed{0}.", { 0: licenseInfo?.licensedTo ? ` to ${licenseInfo.licensedTo}` : '' })
                : tr("{0} trial days remaining.", { 0: trialDays })}
            </p>
          ) : (
            <p className="text-center text-sm text-red-600 mb-4">
              {licenseInfo?.clockTampered
                ? tr("Please correct the computer clock.")
                : tr("Your trial or license has ended.")}
            </p>
          )}
          <div className="mb-4">{machineCodeBox}</div>

          {error && (
            <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">{error}</div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">{tr("License Key")}</label>
              <input
                type="text"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder="IPOS1... or IPOSS1..."
                className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 font-mono text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              onClick={handleActivate}
              disabled={loading || !licenseKey}
              className="w-full py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? tr("Activating...") : tr("Activate")}
            </button>
            {licenseInfo?.canLogin && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('login');
                }}
                className="w-full text-sm text-gray-600 hover:text-gray-900"
              >
                {tr("Back to login")}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow-md w-[400px]">
        <h2 className="text-2xl font-bold text-center mb-2">{tr("Login")}</h2>
        {!activated && (
          <p className="text-center text-xs text-gray-500 mb-4">
            {tr("{0} trial days remaining", { 0: trialDays })} •{' '}
            <button
              type="button"
              onClick={() => {
                setError('');
                setStep('license');
              }}
              className="text-blue-600 hover:text-blue-800"
            >
              {tr("Enter license key")}
            </button>
          </p>
        )}
        {activated && licenseInfo?.expiresAt && (
          <p className="text-center text-xs text-gray-500 mb-4">
            {tr("License valid until {0}", {
              0: new Date(licenseInfo.expiresAt).toLocaleDateString(),
            })}
          </p>
        )}
        {licenseInfo?.canLogin && licenseInfo?.message && (
          <p className="mb-4 text-sm text-orange-800 bg-orange-50 p-2 rounded">
            {trMessage(licenseInfo.message)}
          </p>
        )}

        {info && (
          <div className="mb-4 text-sm text-green-800 bg-green-50 p-2 rounded">{info}</div>
        )}
        {error && (
          <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">{tr("User Name")}</label>
            <input
              type="text"
              value={formData.username}
              onChange={(e) => setFormData((prev) => ({ ...prev, username: e.target.value }))}
              required
              className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">{tr("Password")}</label>
            <input
              type="password"
              value={formData.password}
              onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
              required
              className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? tr("Logging in...") : tr("Login")}
          </button>
        </form>

        <div className="mt-6">{machineCodeBox}</div>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setError('');
              setInfo('');
              setStep('reset');
            }}
            className="text-sm text-gray-500 hover:text-gray-800"
          >
            {tr("Forgot admin password?")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
