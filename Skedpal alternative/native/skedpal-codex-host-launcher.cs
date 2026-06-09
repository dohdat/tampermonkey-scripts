using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;

internal static class Program
{
    private const string ConfigFileName = "skedpal-codex-host-launcher.conf";
    private const string LogFileName = "skedpal-codex-host-launcher.log";

    private static int Main()
    {
        try
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            Dictionary<string, string> config = ReadConfig(Path.Combine(baseDir, ConfigFileName));
            string nodePath = GetConfigValue(config, "node", "node");
            string scriptPath = GetRequiredConfigValue(config, "script");

            using (Process child = StartHostProcess(nodePath, scriptPath))
            using (Stream stdin = Console.OpenStandardInput())
            using (Stream stdout = Console.OpenStandardOutput())
            using (FileStream log = OpenLog(baseDir))
            {
                Task inputPump = PumpInput(stdin, child.StandardInput.BaseStream);
                Task outputPump = child.StandardOutput.BaseStream.CopyToAsync(stdout);
                Task errorPump = child.StandardError.BaseStream.CopyToAsync(log);

                child.WaitForExit();
                Task.WaitAll(new[] { outputPump, errorPump }, TimeSpan.FromSeconds(2));
                inputPump.Wait(TimeSpan.FromMilliseconds(500));
                return child.ExitCode;
            }
        }
        catch (Exception error)
        {
            TryWriteLauncherError(error);
            return 1;
        }
    }

    private static Dictionary<string, string> ReadConfig(string configPath)
    {
        Dictionary<string, string> config = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (string line in File.ReadAllLines(configPath))
        {
            int separatorIndex = line.IndexOf('=');
            if (separatorIndex <= 0)
            {
                continue;
            }
            string key = line.Substring(0, separatorIndex).Trim();
            string value = line.Substring(separatorIndex + 1).Trim();
            if (key.Length > 0)
            {
                config[key] = value;
            }
        }
        return config;
    }

    private static string GetConfigValue(Dictionary<string, string> config, string key, string fallback)
    {
        string value;
        return config.TryGetValue(key, out value) && value.Length > 0 ? value : fallback;
    }

    private static string GetRequiredConfigValue(Dictionary<string, string> config, string key)
    {
        string value;
        if (!config.TryGetValue(key, out value) || value.Length == 0)
        {
            throw new InvalidOperationException("Missing native host launcher setting: " + key);
        }
        return value;
    }

    private static Process StartHostProcess(string nodePath, string scriptPath)
    {
        ProcessStartInfo startInfo = new ProcessStartInfo
        {
            FileName = File.Exists(nodePath) ? nodePath : "node",
            Arguments = QuoteArgument(scriptPath),
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = Path.GetDirectoryName(scriptPath) ?? AppDomain.CurrentDomain.BaseDirectory
        };

        Process child = Process.Start(startInfo);
        if (child == null)
        {
            throw new InvalidOperationException("Could not start SkedPal Codex native host.");
        }
        return child;
    }

    private static string QuoteArgument(string value)
    {
        return "\"" + value.Replace("\"", "\\\"") + "\"";
    }

    private static async Task PumpInput(Stream input, Stream output)
    {
        try
        {
            await input.CopyToAsync(output).ConfigureAwait(false);
        }
        finally
        {
            output.Close();
        }
    }

    private static FileStream OpenLog(string baseDir)
    {
        return new FileStream(Path.Combine(baseDir, LogFileName), FileMode.Append, FileAccess.Write, FileShare.Read);
    }

    private static void TryWriteLauncherError(Exception error)
    {
        try
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string logPath = Path.Combine(baseDir, LogFileName);
            File.AppendAllText(logPath, DateTime.UtcNow.ToString("o") + " " + error + Environment.NewLine, Encoding.UTF8);
        }
        catch
        {
        }
    }
}
