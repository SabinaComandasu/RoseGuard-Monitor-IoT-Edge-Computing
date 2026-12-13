using System.Diagnostics;
using System.Security.Cryptography;

namespace RoseGuard.API;

// "Portable" = the self-contained Windows package (RoseGuard.exe). It needs nothing installed:
// SQLite instead of PostgreSQL, the built web app served from wwwroot, Node-RED started
// from the bundled node.exe, and the browser opened on the dashboard.
public static class PortableMode
{
    public const string Url = "http://localhost:5032";

    public static string DataDir { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RoseGuard");

    static Process? nodeRed;

    public static void Configure(WebApplicationBuilder builder)
    {
        Directory.CreateDirectory(DataDir);

        // One random signing key per machine, kept between runs.
        var keyFile = Path.Combine(DataDir, "jwt.key");
        if (!File.Exists(keyFile))
            File.WriteAllText(keyFile, Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)));
        builder.Configuration["Jwt:Key"] = File.ReadAllText(keyFile).Trim();

        builder.Configuration["ConnectionStrings:Default"] =
            $"Data Source={Path.Combine(DataDir, "roseguard.db")}";

        // Optional user settings next to the exe (e.g. the Groq key for the AI features).
        builder.Configuration.AddJsonFile(Path.Combine(AppContext.BaseDirectory, "settings.json"), optional: true);

        builder.WebHost.UseUrls(Url);
    }

    static bool PortInUse(int port)
    {
        try { using var l = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, port); l.Start(); return false; }
        catch (System.Net.Sockets.SocketException) { return true; }
    }

    // A second double-click just opens the browser on the instance that is already running.
    public static bool AlreadyRunning() => PortInUse(5032);

    // True only if the program on port 5032 is a RoseGuard package (not e.g. the dev backend).
    public static bool IsRoseGuardRunning()
    {
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
            return http.GetStringAsync(Url + "/config.js").GetAwaiter().GetResult().Contains("ROSEGUARD_CONFIG");
        }
        catch { return false; }
    }

    public static void StartNodeRed(WebApplication app)
    {
        if (PortInUse(1880))
        {
            app.Logger.LogWarning("Port 1880 is already in use, so the bundled Node-RED was not started");
            return;
        }
        var baseDir = AppContext.BaseDirectory;
        var node    = Path.Combine(baseDir, "node", "node.exe");
        var userDir = Path.Combine(baseDir, "nodered");
        var red     = Path.Combine(userDir, "node_modules", "node-red", "red.js");
        if (!File.Exists(node) || !File.Exists(red))
        {
            app.Logger.LogWarning("Node-RED not bundled, gateway not started");
            return;
        }

        var psi = new ProcessStartInfo(node)
        {
            WorkingDirectory = userDir,      // CSV logs are written here
            UseShellExecute  = false,
            CreateNoWindow   = true,
        };
        psi.ArgumentList.Add(red);
        psi.ArgumentList.Add("--userDir");
        psi.ArgumentList.Add(userDir);
        psi.ArgumentList.Add("--settings");
        psi.ArgumentList.Add(Path.Combine(userDir, "settings.js"));

        nodeRed = Process.Start(psi);
        if (nodeRed is not null) KillWithParent.Attach(nodeRed);
        app.Logger.LogInformation("Node-RED started: editor http://localhost:1880/  dashboard http://localhost:1880/dashboard/roseguard");

        void Stop()
        {
            try { if (nodeRed is { HasExited: false }) nodeRed.Kill(entireProcessTree: true); } catch { }
        }
        app.Lifetime.ApplicationStopping.Register(Stop);
        AppDomain.CurrentDomain.ProcessExit += (_, _) => Stop();
    }

    // A Windows job object with KILL_ON_JOB_CLOSE: when RoseGuard.exe ends for any reason
    // (window closed, crash, killed), Windows also ends Node-RED, so port 1880 is never left busy.
    static class KillWithParent
    {
        static IntPtr job;

        public static void Attach(Process child)
        {
            if (!OperatingSystem.IsWindows()) return;
            try
            {
                if (job == IntPtr.Zero)
                {
                    job = CreateJobObject(IntPtr.Zero, null);
                    var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
                    info.BasicLimitInformation.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                    var size = System.Runtime.InteropServices.Marshal.SizeOf(info);
                    var ptr = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
                    System.Runtime.InteropServices.Marshal.StructureToPtr(info, ptr, false);
                    SetInformationJobObject(job, 9 /* ExtendedLimitInformation */, ptr, (uint)size);
                    System.Runtime.InteropServices.Marshal.FreeHGlobal(ptr);
                }
                AssignProcessToJobObject(job, child.Handle);
            }
            catch { /* best effort: ApplicationStopping still stops it on a normal exit */ }
        }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass, SchedulingClass;
        }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct IO_COUNTERS { public ulong R, W, O, RB, WB, OB; }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
        }

        [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
        static extern IntPtr CreateJobObject(IntPtr attrs, string? name);
        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    }

    // Web Bluetooth needs Edge or Chrome, so prefer Edge (always present on Windows).
    public static void OpenBrowser()
    {
        var url = Url + "/dashboard";
        try { Process.Start(new ProcessStartInfo("msedge", url) { UseShellExecute = true }); }
        catch
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }
    }
}
