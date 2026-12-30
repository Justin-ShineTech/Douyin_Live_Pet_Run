using System;
using System.Diagnostics;
using System.IO;

internal static class StartGame
{
    private static int Main(string[] args)
    {
        if (args.Length > 0)
        {
            Console.Error.WriteLine("This local test build cannot open a live room. Start it without parameters.");
            return 2;
        }

        string root = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(root, "runtime", "node.exe");
        string launcher = Path.Combine(root, "launcher.mjs");
        if (!File.Exists(node) || !File.Exists(launcher))
        {
            Console.Error.WriteLine("Extract the entire ZIP before starting the game.");
            return 1;
        }

        try
        {
            Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e) { e.Cancel = true; };
            var info = new ProcessStartInfo(node, "\"" + launcher + "\"");
            info.WorkingDirectory = root;
            info.UseShellExecute = false;
            using (var child = Process.Start(info))
            {
                child.WaitForExit();
                return child.ExitCode;
            }
        }
        catch (Exception)
        {
            Console.Error.WriteLine("Could not start the bundled runtime.");
            return 1;
        }
    }
}
