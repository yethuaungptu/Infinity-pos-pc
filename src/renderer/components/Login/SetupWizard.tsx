import React, { useState } from 'react';
import { errorMessage } from '../../utils/errors';
import { tr, trMessage } from '../../i18n';

// First-run setup, shown instead of the login page while this computer has no
// staff accounts. The quickest way is the shop's setup file (.ipos) from the
// IPOS License Generator: it fills in the shop details, the cloud database and
// the shop license. "New shop" creates the owner's admin account; "Join"
// downloads an existing shop's data and accounts from its cloud database.

interface SetupWizardProps {
  machineCode: string;
  onDone: (message: string) => void;
}

type Step = 'choose' | 'file' | 'fileSummary' | 'new' | 'join' | 'license';

interface FileSummary {
  fileName: string;
  shop: { name: string; address: string; phone: string; email: string };
  license: { name: string; seats: number; exp: string | null } | null;
  cloud: { host: string; dbName: string; reachable: boolean; staffCount: number } | null;
  suggestion: 'join' | 'new';
}

const inputClass =
  'mt-1 block w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-blue-500';
const labelClass = 'block text-sm font-medium text-gray-700';

const SetupWizard: React.FC<SetupWizardProps> = ({ machineCode, onDone }) => {
  const [step, setStep] = useState<Step>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  const [shop, setShop] = useState({ name: '', address: '', phone: '' });
  const [owner, setOwner] = useState({
    firstName: '',
    lastName: '',
    username: '',
    password: '',
    confirm: '',
  });
  const [useCloud, setUseCloud] = useState(true);
  const [cloud, setCloud] = useState({ uri: '', dbName: 'infinity_pos' });
  const [cloudTest, setCloudTest] = useState<{ ok: boolean; text: string } | null>(null);

  const [fromFile, setFromFile] = useState(false);
  const [fileName, setFileName] = useState('');
  const [pin, setPin] = useState('');
  const [summary, setSummary] = useState<FileSummary | null>(null);
  const [licensed, setLicensed] = useState(false);

  const [licenseKey, setLicenseKey] = useState('');
  const [licenseMsg, setLicenseMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const testCloud = async () => {
    setCloudTest(null);
    setBusy(true);
    try {
      const res = await window.api.setupTestCloud({
        uri: cloud.uri,
        dbName: cloud.dbName || undefined,
      });
      setCloudTest({ ok: res.ok, text: trMessage(res.message) });
    } catch (e) {
      setCloudTest({ ok: false, text: errorMessage(e, tr("Connection failed.")) });
    } finally {
      setBusy(false);
    }
  };

  const createShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (owner.password !== owner.confirm) {
      setError(tr("The passwords do not match."));
      return;
    }
    setBusy(true);
    try {
      const res = await window.api.setupCreateShop({
        store: shop,
        owner: {
          firstName: owner.firstName,
          lastName: owner.lastName,
          username: owner.username,
          password: owner.password,
        },
        cloud:
          !fromFile && useCloud && cloud.uri.trim()
            ? { uri: cloud.uri.trim(), dbName: cloud.dbName || undefined }
            : null,
        fromFile,
      });
      setDoneMessage(tr("Shop created. Log in as \"{0}\".", { 0: res.username }));
      await afterSetup(res.licenseMessage);
    } catch (err) {
      setError(errorMessage(err, tr("Setup failed.")));
    } finally {
      setBusy(false);
    }
  };

  const joinShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await window.api.setupJoinShop(
        fromFile
          ? { fromFile: true }
          : { uri: cloud.uri.trim(), dbName: cloud.dbName || undefined },
      );
      setDoneMessage(
        tr("Shop data downloaded ({0} staff accounts). Log in with your usual username and password.", { 0: res.staffCount }),
      );
      await afterSetup(res.licenseMessage);
    } catch (err) {
      setError(errorMessage(err, tr("Could not join the shop.")));
    } finally {
      setBusy(false);
    }
  };

  // Shows the license result of setup; skips the key step when already licensed.
  const afterSetup = async (licenseMessage: string | null) => {
    let status: any = null;
    try {
      status = await window.api.getLicenseStatus();
    } catch {
      /* ignore */
    }
    const ok = !!status?.activated;
    setLicensed(ok);
    if (licenseMessage) setLicenseMsg({ ok, text: trMessage(licenseMessage) });
    setStep('license');
  };

  const openFile = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await window.api.setupChooseFile();
      if (!res) return;
      setFileName(res.fileName);
      setPin('');
      setStep('file');
    } catch (err) {
      setError(errorMessage(err, tr("Could not open the file.")));
    } finally {
      setBusy(false);
    }
  };

  const unlockFile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res: FileSummary = await window.api.setupUnlockFile(pin);
      setSummary(res);
      setFromFile(true);
      setShop({ name: res.shop.name, address: res.shop.address, phone: res.shop.phone });
      setStep('fileSummary');
    } catch (err) {
      setError(errorMessage(err, tr("Could not read the setup file.")));
    } finally {
      setBusy(false);
    }
  };

  const activate = async () => {
    setLicenseMsg(null);
    setBusy(true);
    try {
      const res = await window.api.activateLicense(licenseKey.trim());
      setLicenseMsg({ ok: res.ok, text: trMessage(res.message) });
      if (res.ok) setLicensed(true);
    } catch (err) {
      setLicenseMsg({ ok: false, text: errorMessage(err, tr("Activation failed.")) });
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(machineCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const errorBox = error ? (
    <div className="mb-4 text-sm text-red-600 bg-red-100 p-2 rounded">{error}</div>
  ) : null;

  const cloudFields = (
    <div className="space-y-3">
      <label className={labelClass}>
        {tr("MongoDB Atlas connection string")}
        <input
          type="password"
          autoComplete="off"
          value={cloud.uri}
          onChange={(e) => {
            setCloud((c) => ({ ...c, uri: e.target.value }));
            setCloudTest(null);
          }}
          placeholder="mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/"
          className={`${inputClass} font-mono text-xs`}
        />
      </label>
      <label className={labelClass}>
        {tr("Database name")}
        <input
          type="text"
          value={cloud.dbName}
          onChange={(e) => {
            setCloud((c) => ({ ...c, dbName: e.target.value }));
            setCloudTest(null);
          }}
          className={inputClass}
        />
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={testCloud}
          disabled={busy || !cloud.uri.trim()}
          className="px-3 py-1.5 border border-gray-300 rounded-md text-sm hover:bg-gray-50 disabled:opacity-50"
        >
          {tr("Test connection")}
        </button>
        {cloudTest && (
          <span className={`text-sm ${cloudTest.ok ? 'text-green-700' : 'text-red-600'}`}>
            {cloudTest.text}
          </span>
        )}
      </div>
    </div>
  );

  const shell = (title: string, subtitle: string, body: React.ReactNode) => (
    <div className="flex items-center justify-center min-h-screen bg-gray-100 py-8">
      <div className="bg-white p-8 rounded-lg shadow-md w-[520px]">
        <h2 className="text-2xl font-bold text-center mb-1">{title}</h2>
        <p className="text-center text-sm text-gray-600 mb-6">{subtitle}</p>
        {body}
      </div>
    </div>
  );

  if (step === 'choose') {
    return shell(
      tr("Set up Infinity POS"),
      tr("This computer has no accounts yet. How is it being used?"),
      <div className="space-y-3">
        {errorBox}
        <button
          type="button"
          onClick={openFile}
          disabled={busy}
          className="w-full text-left p-4 border-2 border-blue-500 bg-blue-50 rounded-lg hover:bg-blue-100"
        >
          <div className="font-semibold">{tr("Open the shop setup file (recommended)")}</div>
          <div className="text-sm text-gray-600">
            {tr("The .ipos file from your vendor. Fills in the shop, its cloud database and its license. You need the file's PIN.")}
          </div>
        </button>
        <div className="text-center text-xs text-gray-500 pt-2">{tr("or set up by hand")}</div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setFromFile(false);
            setStep('new');
          }}
          className="w-full text-left p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50"
        >
          <div className="font-semibold">{tr("Set up a new shop")}</div>
          <div className="text-sm text-gray-600">
            {tr("First computer of a shop. Create the owner's admin account and connect the shop's cloud database.")}
          </div>
        </button>
        <button
          type="button"
          onClick={() => {
            setError('');
            setFromFile(false);
            setStep('join');
          }}
          className="w-full text-left p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50"
        >
          <div className="font-semibold">{tr("Join an existing shop")}</div>
          <div className="text-sm text-gray-600">
            {tr("Another computer for a shop that is already set up. Downloads the shop's data and staff accounts from its cloud database.")}
          </div>
        </button>
      </div>,
    );
  }

  if (step === 'file') {
    return shell(
      tr("Open setup file"),
      fileName,
      <form onSubmit={unlockFile} className="space-y-4">
        {errorBox}
        <label className={labelClass}>
          {tr("PIN for this setup file")}
          <input
            type="password"
            autoFocus
            required
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className={`${inputClass} tracking-widest`}
          />
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setError('');
              setStep('choose');
            }}
            className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
          >
            {tr("Back")}
          </button>
          <button
            type="submit"
            disabled={busy || !pin.trim()}
            className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? tr("Opening...") : tr("Open")}
          </button>
        </div>
      </form>,
    );
  }

  if (step === 'fileSummary' && summary) {
    const joinSuggested = summary.suggestion === 'join';
    return shell(
      summary.shop.name,
      [summary.shop.address, summary.shop.phone].filter(Boolean).join(' · ') || summary.fileName,
      <div className="space-y-4">
        {errorBox}
        <dl className="bg-gray-50 border rounded p-3 text-sm space-y-1">
          <div className="flex justify-between">
            <dt className="text-gray-600">{tr("License")}</dt>
            <dd>
              {summary.license
                ? tr("{0} computer{1}, {2}", { 0: summary.license.seats, 1: summary.license.seats === 1 ? '' : 's', 2: summary.license.exp
                      ? `until ${new Date(summary.license.exp).toLocaleDateString()}`
                      : 'no end date' })
                : tr("Not included")}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-gray-600">{tr("Cloud database")}</dt>
            <dd>
              {!summary.cloud && tr("Not included")}
              {summary.cloud && !summary.cloud.reachable && (
                <span className="text-red-600">{tr("Cannot connect (check internet)")}</span>
              )}
              {summary.cloud &&
                summary.cloud.reachable &&
                (summary.cloud.staffCount > 0
                  ? tr("Existing shop, {0} staff accounts", { 0: summary.cloud.staffCount })
                  : tr("New, empty"))}
            </dd>
          </div>
        </dl>
        {summary.cloud && !summary.cloud.reachable && (
          <p className="text-sm text-gray-600">
            {tr("Setting up needs the internet once, to check whether this shop already has data. Connect and open the file again.")}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setError('');
              setFromFile(false);
              setStep('choose');
            }}
            className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
          >
            {tr("Back")}
          </button>
          {joinSuggested ? (
            <button
              type="button"
              onClick={(e) => joinShop(e as unknown as React.FormEvent)}
              disabled={busy}
              className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? tr("Downloading shop data...") : tr("Add this computer to the shop")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setError('');
                setStep('new');
              }}
              disabled={busy || (!!summary.cloud && !summary.cloud.reachable)}
              className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {tr("Set up as a new shop")}
            </button>
          )}
        </div>
      </div>,
    );
  }

  if (step === 'new') {
    return shell(
      tr("New shop"),
      tr("Shop details appear on receipts. The owner account is the first admin."),
      <form onSubmit={createShop} className="space-y-5">
        {errorBox}
        <fieldset className="space-y-3">
          <legend className="font-semibold text-gray-900 mb-1">{tr("Shop")}</legend>
          <label className={labelClass}>
            {tr("Shop name *")}
            <input
              required
              value={shop.name}
              onChange={(e) => setShop((s) => ({ ...s, name: e.target.value }))}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            {tr("Address")}
            <input
              value={shop.address}
              onChange={(e) => setShop((s) => ({ ...s, address: e.target.value }))}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            {tr("Phone")}
            <input
              value={shop.phone}
              onChange={(e) => setShop((s) => ({ ...s, phone: e.target.value }))}
              className={inputClass}
            />
          </label>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="font-semibold text-gray-900 mb-1">{tr("Owner's admin account")}</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>
              {tr("First name *")}
              <input
                required
                value={owner.firstName}
                onChange={(e) => setOwner((o) => ({ ...o, firstName: e.target.value }))}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              {tr("Last name")}
              <input
                value={owner.lastName}
                onChange={(e) => setOwner((o) => ({ ...o, lastName: e.target.value }))}
                className={inputClass}
              />
            </label>
          </div>
          <label className={labelClass}>
            {tr("Username *")}
            <input
              required
              autoComplete="off"
              value={owner.username}
              onChange={(e) => setOwner((o) => ({ ...o, username: e.target.value }))}
              className={inputClass}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>
              {tr("Password * (6+ characters)")}
              <input
                type="password"
                required
                minLength={6}
                value={owner.password}
                onChange={(e) => setOwner((o) => ({ ...o, password: e.target.value }))}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              {tr("Confirm password *")}
              <input
                type="password"
                required
                minLength={6}
                value={owner.confirm}
                onChange={(e) => setOwner((o) => ({ ...o, confirm: e.target.value }))}
                className={inputClass}
              />
            </label>
          </div>
        </fieldset>

        {!fromFile && (
        <fieldset className="space-y-3">
          <legend className="font-semibold text-gray-900 mb-1">{tr("Cloud database")}</legend>
          <label className="flex items-center text-sm text-gray-700">
            <input
              type="checkbox"
              checked={useCloud}
              onChange={(e) => setUseCloud(e.target.checked)}
              className="h-4 w-4 mr-2"
            />
            {tr("Connect this shop's MongoDB Atlas now (needed for more computers and cloud backup)")}
          </label>
          {useCloud && cloudFields}
        </fieldset>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setStep(fromFile ? 'fileSummary' : 'choose')}
            className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
          >
            {tr("Back")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? tr("Setting up...") : tr("Create shop")}
          </button>
        </div>
      </form>,
    );
  }

  if (step === 'join') {
    return shell(
      tr("Join an existing shop"),
      tr("Enter the shop's own Atlas connection. Its data and staff accounts are downloaded to this computer."),
      <form onSubmit={joinShop} className="space-y-5">
        {errorBox}
        {cloudFields}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setStep('choose')}
            className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
          >
            {tr("Back")}
          </button>
          <button
            type="submit"
            disabled={busy || !cloud.uri.trim()}
            className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? tr("Downloading shop data...") : tr("Connect and download")}
          </button>
        </div>
      </form>,
    );
  }

  // step === 'license'
  if (licensed && !licenseKey) {
    return shell(
      tr("Ready"),
      doneMessage,
      <div className="space-y-4">
        {licenseMsg && (
          <div className="text-sm p-2 rounded bg-green-50 text-green-800">{licenseMsg.text}</div>
        )}
        <button
          type="button"
          onClick={() => onDone(doneMessage)}
          className="w-full py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700"
        >
          {tr("Continue to login")}
        </button>
      </div>,
    );
  }
  return shell(
    tr("License for this computer"),
    doneMessage,
    <div className="space-y-4">
      <div className="bg-gray-50 border rounded p-3 text-sm">
        <div className="text-gray-600 mb-1">{tr("Device ID (for a single-computer key):")}</div>
        <div className="flex items-center justify-between">
          <span className="font-mono font-semibold tracking-wider">{machineCode || '...'}</span>
          <button
            type="button"
            onClick={copyCode}
            className="text-blue-600 hover:text-blue-800 text-xs"
          >
            {copied ? tr("Copied") : tr("Copy")}
          </button>
        </div>
      </div>
      <label className={labelClass}>
        {tr("License key")}
        <input
          value={licenseKey}
          onChange={(e) => setLicenseKey(e.target.value)}
          placeholder="IPOS1... or IPOSS1..."
          className={`${inputClass} font-mono text-xs`}
        />
      </label>
      {licenseMsg && (
        <div
          className={`text-sm p-2 rounded ${
            licenseMsg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'
          }`}
        >
          {licenseMsg.text}
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={activate}
          disabled={busy || !licenseKey.trim() || licensed}
          className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {tr("Activate")}
        </button>
        <button
          type="button"
          onClick={() => onDone(doneMessage)}
          className="flex-1 py-2 px-4 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
        >
          {licensed ? tr("Continue to login") : tr("Skip (use trial)")}
        </button>
      </div>
    </div>,
  );
};

export default SetupWizard;
