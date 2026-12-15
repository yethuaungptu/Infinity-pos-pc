import React, { useEffect, useState } from 'react';
import { errorMessage } from '../../utils/errors';

interface LoginPageProps {
  onLogin: (user: any) => void;
}

const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [step, setStep] = useState<
    'loading' | 'license' | 'login' | 'changePassword'
  >('loading');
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
  const [restoring, setRestoring] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState('');

  useEffect(() => {
    const check = async () => {
      try {
        const status: any = await window.api.getLicenseStatus();
        setTrialDays(status.trialDaysRemaining);
        setActivated(status.activated);
        setMachineCode(status.machineCode || '');
        setLicenseInfo(status);
        if (status.canLogin) {
          setStep('login');
        } else {
          setError(status.message || '');
          setStep('license');
        }
      } catch {
        setStep('login');
      }
    };
    check();
  }, []);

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
          setError(status.message || res.message);
        }
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError(errorMessage(err, 'Activation failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    setRestoreMsg('');
    try {
      const res: any = await window.api.restoreFromCloud();
      setRestoreMsg(res.message);
    } catch (err: any) {
      setRestoreMsg(err.message || 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  const handleActivateAndRestore = async () => {
    if (!activated) {
      setLoading(true);
      setError('');
      try {
        const res: any = await window.api.activateLicense(licenseKey);
        if (!res.ok) {
          setError(res.message);
          setLoading(false);
          return;
        }
        setActivated(true);
      } catch (err: any) {
        setError(errorMessage(err, 'Activation failed.'));
        setLoading(false);
        return;
      }
      setLoading(false);
    }
    await handleRestore();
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
        setError('Invalid username or password.');
      }
    } catch (err: any) {
      setError(errorMessage(err, 'Login failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pw.next !== pw.confirm) {
      setError('The new passwords do not match.');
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
      setError(errorMessage(err, 'Could not change the password.'));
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
        Your machine code (send this to your vendor to get a license key):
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
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );

  if (step === 'changePassword') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="bg-white p-8 rounded-lg shadow-md w-[400px]">
          <h2 className="text-2xl font-bold text-center mb-2">
            Change your password
          </h2>
          <p className="text-center text-sm text-gray-600 mb-4">
            {pendingUser?.username
              ? `Hi ${pendingUser.username}, please`
              : 'Please'}{' '}
            set a new password before continuing. The default password is
            not safe to keep.
          </p>
          {error && (
            <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">
              {error}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">
                New password (at least 6 characters)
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
                Confirm new password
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
              {loading ? 'Saving...' : 'Save and continue'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (step === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="text-gray-500">Checking...</div>
      </div>
    );
  }

  if (step === 'license') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="bg-white p-8 rounded-lg shadow-md w-[420px]">
          <h2 className="text-2xl font-bold text-center mb-2">Activate License</h2>
          {licenseInfo?.canLogin ? (
            <p className="text-center text-sm text-gray-600 mb-4">
              {activated
                ? `Licensed${licenseInfo?.licensedTo ? ` to ${licenseInfo.licensedTo}` : ''}.`
                : `${trialDays} trial days remaining.`}
            </p>
          ) : (
            <p className="text-center text-sm text-red-600 mb-4">
              {licenseInfo?.clockTampered
                ? 'Please correct the computer clock.'
                : 'Your trial or license has ended.'}
            </p>
          )}
          <div className="mb-4">{machineCodeBox}</div>

          {error && (
            <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">{error}</div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">License Key</label>
              <input
                type="text"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder="IPOS1...."
                className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 font-mono text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              onClick={handleActivate}
              disabled={loading || !licenseKey}
              className="w-full py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Activating...' : 'Activate'}
            </button>
            <div className="border-t pt-4 mt-4">
              <p className="text-sm text-gray-600 mb-2">Already have data in the cloud?</p>
              <button
                onClick={handleRestore}
                disabled={restoring}
                className="w-full py-2 px-4 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50"
              >
                {restoring ? 'Restoring...' : 'Restore from Cloud'}
              </button>
              {restoreMsg && (
                <p className="mt-2 text-sm text-center text-gray-700">{restoreMsg}</p>
              )}
            </div>
            {licenseInfo?.canLogin && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('login');
                }}
                className="w-full text-sm text-gray-600 hover:text-gray-900"
              >
                Back to login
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
        <h2 className="text-2xl font-bold text-center mb-2">Login</h2>
        {!activated && (
          <p className="text-center text-xs text-gray-500 mb-4">
            {trialDays} trial days remaining •{' '}
            <button
              type="button"
              onClick={() => {
                setError('');
                setStep('license');
              }}
              className="text-blue-600 hover:text-blue-800"
            >
              Enter license key
            </button>
          </p>
        )}
        {activated && licenseInfo?.expiresAt && (
          <p className="text-center text-xs text-gray-500 mb-4">
            License valid until{' '}
            {new Date(licenseInfo.expiresAt).toLocaleDateString()}
          </p>
        )}

        {error && (
          <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">User Name</label>
            <input
              type="text"
              value={formData.username}
              onChange={(e) => setFormData((prev) => ({ ...prev, username: e.target.value }))}
              required
              className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Password</label>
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
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <div className="border-t pt-4 mt-6">
          <details className="group">
            <summary className="text-sm text-gray-500 cursor-pointer hover:text-gray-700 select-none">
              Restore from Cloud
            </summary>
            <div className="mt-3 space-y-3">
              {!activated && (
                <div>
                  <label className="block text-sm font-medium text-gray-700">License Key</label>
                  <input
                    type="text"
                    value={licenseKey}
                    onChange={(e) => setLicenseKey(e.target.value)}
                    placeholder="Enter license key"
                    className="mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
              <button
                onClick={handleActivateAndRestore}
                disabled={restoring || (!activated && !licenseKey)}
                className="w-full py-2 px-4 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 text-sm"
              >
                {restoring ? 'Restoring...' : activated ? 'Restore from Cloud' : 'Activate & Restore'}
              </button>
              {restoreMsg && (
                <p className="text-sm text-center text-gray-700">{restoreMsg}</p>
              )}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
