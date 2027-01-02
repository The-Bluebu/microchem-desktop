using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Controls;
using System.Windows.Shapes;
using System.IO;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using F=System.Windows.Forms;
using P=System.IO.Path;
class Setup {
 static Stream Res(string name){return typeof(Setup).Assembly.GetManifestResourceStream(name);}
 static SolidColorBrush Ink(string c){return new SolidColorBrush((Color)ColorConverter.ConvertFromString(c));}
 static void Draw(Canvas canvas){
 var lines=new StreamReader(Res("mol")).ReadToEnd().Split('\n');
 var atoms=lines.Skip(4).Take(113).Select(l=>l.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries)).Select(a=>new{X=118+15*double.Parse(a[0]),Y=149-15*double.Parse(a[1]),Z=double.Parse(a[2]),E=a[3]}).ToArray();
 foreach(var l in lines.Skip(117).Take(119)){
 var a=atoms[int.Parse(l.Substring(0,3))-1];var b=atoms[int.Parse(l.Substring(3,3))-1];
 canvas.Children.Add(new Line{X1=a.X,Y1=a.Y,X2=b.X,Y2=b.Y,Stroke=Ink("#70978C"),StrokeThickness=1.6});}
 foreach(var a in atoms.OrderBy(a=>a.Z)){
 double r=a.E=="H"?3:6;
 var g=new RadialGradientBrush(Ink(a.E=="O"?"#FFB588":a.E=="N"?"#ABCBFF":a.E=="H"?"#FFFFFF":"#BDE7DA").Color,Ink(a.E=="O"?"#AD573B":a.E=="N"?"#517FC2":"#4D8577").Color);
 g.GradientOrigin=new Point(.27,.21);g.RadiusX=g.RadiusY=.67;
 var e=new Ellipse{Width=r*2,Height=r*2,Fill=g};Canvas.SetLeft(e,a.X-r);Canvas.SetTop(e,a.Y-r);canvas.Children.Add(e);}
 }
 [STAThread] static void Main(){
 System.Threading.Thread.CurrentThread.CurrentCulture=System.Globalization.CultureInfo.InvariantCulture;
 var w=(Window)System.Windows.Markup.XamlReader.Load(Res("view"));
 double s=Math.Min(1,Math.Min(SystemParameters.WorkArea.Width/784,SystemParameters.WorkArea.Height/488));
 ((Border)w.Content).LayoutTransform=new ScaleTransform(s,s);w.Width*=s;w.Height*=s;
 Draw((Canvas)w.FindName("mol"));
 var path=(TextBox)w.FindName("folder");var btn=(Button)w.FindName("install");
 var msg=(TextBlock)w.FindName("message");var head=(TextBlock)w.FindName("head");
 var note=(TextBlock)w.FindName("note");var progress=(ProgressBar)w.FindName("progress");
 var options=(StackPanel)w.FindName("options");var check=(CheckBox)w.FindName("shortcut");
 path.Text=P.Combine("%LocalAppData%",@"Programs\Microchem\Science 01");
 bool busy=false,done=false;
 w.MouseLeftButtonDown+=(o,e)=>w.DragMove();
 w.Closing+=(o,e)=>e.Cancel=busy;
 ((Button)w.FindName("exit")).Click+=(o,e)=>w.Close();
 ((Button)w.FindName("browse")).Click+=(o,e)=>{using(var f=new F.FolderBrowserDialog{Description="选择上级文件夹，将在其中新建 Microchem Science 01"})if(f.ShowDialog()==F.DialogResult.OK)path.Text=P.Combine(f.SelectedPath,"Microchem Science 01");};
 btn.Click+=async(o,e)=>{
 if(busy)return;
 string tmp=P.Combine(P.GetTempPath(),Guid.NewGuid()+".exe");
 try{
 string input=Environment.ExpandEnvironmentVariables(path.Text.Trim());
 if(!System.Text.RegularExpressions.Regex.IsMatch(input,@"^[A-Za-z]:\\[^\\]")||input.Length>110||input.Contains("\"")||input.Substring(2).Contains(":"))throw new Exception("请填写较短的本地绝对路径，例如 D:\\Apps\\Microchem。");
 string d=P.GetFullPath(input);
 string app=P.Combine(d,"Microchem 6.1 UI.2 Preview.exe");
 if(done){Process.Start(new ProcessStartInfo(app){WorkingDirectory=d});w.Close();return;}
 if(Directory.Exists(d)||File.Exists(d))throw new Exception("请选择尚不存在的新目录，以免覆盖原有文件。");
 const string key=@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Uninstall\MicrochemScience01";
 if(Microsoft.Win32.Registry.GetValue(key,"InstallLocation",null)!=null)throw new Exception("已安装此版本，请先从 Windows 设置卸载。");
 bool link=check.IsChecked==true;
 foreach(var folder in new[]{Environment.SpecialFolder.Programs,Environment.SpecialFolder.DesktopDirectory})
 if((link||folder==Environment.SpecialFolder.Programs)&&File.Exists(P.Combine(Environment.GetFolderPath(folder),"Microchem 6.1 Science 01.lnk")))throw new Exception("已有同名快捷方式，请先重命名。");
 busy=true;btn.IsEnabled=false;btn.Content="正在安装…";msg.Text="";
 options.Visibility=Visibility.Collapsed;progress.Visibility=Visibility.Visible;progress.IsIndeterminate=true;
 await Task.Run(()=>{
 using(var src=Res("engine"))using(var dst=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write))src.CopyTo(dst);
 var psi=new ProcessStartInfo(tmp,"/D="+d){UseShellExecute=false};
 psi.EnvironmentVariables["MC_DESKTOP"]=link?"yes":"no";
 using(var proc=Process.Start(psi)){proc.WaitForExit();if(proc.ExitCode!=0||!File.Exists(app)||!File.Exists(P.Combine(d,"Uninstall.exe")))throw new Exception("安装未完成，请检查可用空间和目录权限。");}
 });
 done=true;head.Text="安装完成";note.Text=link?"可以从桌面或开始菜单打开 Microchem。":"可以从开始菜单打开 Microchem。";btn.Content="打开 Microchem    →";
 }catch(Exception ex){msg.Text=ex.Message;if(!done){options.Visibility=Visibility.Visible;btn.Content="开始安装    →";}}
 finally{progress.Visibility=Visibility.Collapsed;busy=false;btn.IsEnabled=true;try{File.Delete(tmp);}catch{}}
 };
 w.ShowDialog();
 }
}