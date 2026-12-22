using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Windows.Forms;

[assembly: AssemblyProduct("szShare")]
[assembly: AssemblyTitle("szShare Setup")]

internal static class Setup
{
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool IsWow64Process2(IntPtr process, out ushort processMachine, out ushort nativeMachine);

    private static string NativeArchitecture()
    {
        ushort processMachine, native;
        using (Process process = Process.GetCurrentProcess())
        {
            if (!IsWow64Process2(process.Handle, out processMachine, out native))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        switch (native)
        {
            case 0x8664: return "x64";
            case 0xaa64: return "arm64";
            default: throw new PlatformNotSupportedException("64비트 Windows(x64 또는 ARM64)가 필요합니다.");
        }
    }

    private static void Check(Stream input, string arch)
    {
        using (SHA256 sha = SHA256.Create())
        {
            string expected = arch == "arm64" ? Payload.Arm64 : Payload.X64;
            if (Convert.ToBase64String(sha.ComputeHash(input)) != expected)
                throw new InvalidDataException("설치 파일이 손상되었습니다. 다시 내려받아 주세요.");
        }
    }

    private static Stream OpenSetup(string arch)
    {
        Stream stream = typeof(Setup).Assembly.GetManifestResourceStream(arch);
        if (stream == null) throw new InvalidDataException("설치 파일을 찾을 수 없습니다.");
        return stream;
    }

    private static int Install(string arch)
    {
        string dir = Path.Combine(Path.GetTempPath(), "szShare-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string file = Path.Combine(dir, "szShare-win-" + arch + "-Setup.exe");
        try
        {
            using (Stream source = OpenSetup(arch))
            using (FileStream output = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                source.CopyTo(output);
            using (FileStream verified = File.OpenRead(file))
            {
                Check(verified, arch);
                var start = new ProcessStartInfo(file) { UseShellExecute = false, WorkingDirectory = dir };
                using (Process installer = Process.Start(start))
                {
                    installer.WaitForExit();
                    return installer.ExitCode;
                }
            }
        }
        finally
        {
            try { File.Delete(file); Directory.Delete(dir); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool verify = args.Length == 1 && args[0] == "--verify";
        try
        {
            string arch = NativeArchitecture();
            if (verify)
            {
                foreach (string name in new[] { "x64", "arm64" })
                    using (Stream input = OpenSetup(name)) Check(input, name);
                Console.WriteLine(arch);
                return 0;
            }
            if (args.Length != 0) return 2;
            return Install(arch);
        }
        catch (Exception error)
        {
            if (verify) Console.Error.WriteLine(error.Message);
            else MessageBox.Show(error.Message, "szShare 설치", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
